// End-to-end API test for overtime (shift length and overtime rate in Settings, overtime from In/Out punches,
// paid on salary, fixed on the payslip), against a throwaway Postgres made just for this run (its own temp folder
// and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port range (advances 5439x, leaves 5438x, claims 5437x, billing 5436x, holidays 5435x, half days 5434x).
const PORT = 54330 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-overtime-test-'));
const pg = new EmbeddedPostgres({ databaseDir: join(dir, 'pg'), user: 'postgres', password: 'postgres', port: PORT, persistent: false, onLog: () => {} });
const backend = fileURLToPath(new URL('..', import.meta.url));

let base = '';
let server: { close: () => void } | undefined;
let prisma: typeof import('../src/lib/db.js').prisma;
let rules: typeof import('../src/lib/rules.js');

type Jar = { cookie: string };
async function call<T = any>(jar: Jar | null, path: string, body?: unknown, method?: string): Promise<{ status: number; data: T }> {
  const res = await fetch(`${base}/api${path}`, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(jar?.cookie ? { cookie: jar.cookie } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const set = res.headers.get('set-cookie');
  if (jar && set) jar.cookie = set.split(';')[0];
  return { status: res.status, data: (await res.json().catch(() => ({}))) as T };
}

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('rollcall_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_test`;
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  execSync('npx prisma db push --skip-generate', { cwd: backend, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  ({ prisma } = await import('../src/lib/db.js'));
  rules = await import('../src/lib/rules.js');
  const { app } = await import('../src/server.js');
  const s = app.listen(0);
  await new Promise((r) => s.once('listening', r));
  base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  server = s;
}, 120_000);

afterAll(async () => {
  server?.close();
  await prisma?.$disconnect();
  await pg.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}, 60_000);

type Row = { userId: string; workingDays: number; paidDays: number; overtimeMinutes: number; overtimeMinor: number; professionalTaxMinor: number; netMinor: number };
type GridDay = { date: string; status: string; dayOff?: boolean; overtimeMinutes?: number };

describe('overtime, end to end', () => {
  const owner: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  let staffId = '';
  let businessId = '';
  let lastMonth = '';
  let lastWork: string[] = [];
  let sunday = '';
  const SALARY = 2_250_000; // ₹22,500: below the professional tax line

  const salaryRow = async (month: string) => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${month}`)).data.rows.find((r) => r.userId === staffId)!;
  const grid = async (month: string) => (await call<{ people: { id: string; days: GridDay[] }[] }>(owner, `/owner/month?month=${month}`)).data.people.find((p) => p.id === staffId)!.days;
  const expectedPay = (minutes: number, rate: number) => Math.round((SALARY * minutes * rate) / (lastWork.length * 540));

  it('owner signs up; the shop starts with a 9-hour shift and overtime recorded but not paid', async () => {
    const thisMonth = rules.todayIst().slice(0, 7);
    lastMonth = rules.nextMonth(thisMonth, -1);
    const dates = rules.datesOfMonth(lastMonth);
    lastWork = dates.filter((d) => rules.weekday(d) !== 0);
    sunday = dates.find((d) => rules.weekday(d) === 0)!;
    expect((await call(owner, '/auth/signup', { businessName: 'Overtime Traders', name: 'Om Owner', mobile: '9633333333', password: 'owner-pass-1' })).status).toBe(201);
    const me = await call<{ business: { shiftMinutes: number; overtimeRate: number } }>(owner, '/auth/me');
    expect(me.data.business).toMatchObject({ shiftMinutes: 540, overtimeRate: 0 });
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Vijay Rao', mobile: '9644444444', monthlySalaryRupees: 22500, joiningDate: '2026-01-01' });
    staffId = add.data.id;
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: staffId } })).businessId;
    await call(staffJar, '/auth/login', { mobile: '9644444444', password: add.data.tempPassword });
    expect((await call(staffJar, '/auth/password', { password: 'vijay-pass-1' })).status).toBe(200);
    // Every working day last month, 09:30 to 18:30 (exactly the shift). One evening till 20:40, and four hours on a Sunday.
    const punches = lastWork.flatMap((date) => [
      { businessId, userId: staffId, date, kind: 'In', time: '09:30' },
      { businessId, userId: staffId, date, kind: 'Out', time: date === lastWork[4] ? '20:40' : '18:30' },
    ]);
    punches.push({ businessId, userId: staffId, date: sunday, kind: 'In', time: '10:00' }, { businessId, userId: staffId, date: sunday, kind: 'Out', time: '14:00' });
    await prisma.punch.createMany({ data: punches });
  });

  it('overtime shows per day on the month grid; Sunday work is Present (not Late) and not an extra working day', async () => {
    const days = await grid(lastMonth);
    expect(days.find((d) => d.date === lastWork[4])!.overtimeMinutes).toBe(120); // 2h 10m over -> 2h
    const sun = days.find((d) => d.date === sunday)!;
    expect(sun).toMatchObject({ status: 'Present', dayOff: true, overtimeMinutes: 240 });
    expect(days.find((d) => d.date === lastWork[0])!.overtimeMinutes).toBeUndefined();
    const r = await salaryRow(lastMonth);
    expect(r).toMatchObject({ workingDays: lastWork.length, paidDays: lastWork.length, overtimeMinutes: 360, overtimeMinor: 0, netMinor: SALARY });
  });

  it('the owner sets overtime to 1.5×: it is paid on top; bad settings are refused', async () => {
    expect((await call(owner, '/owner/business', { overtimeRate: 3 }, 'PATCH')).status).toBe(400);
    expect((await call(owner, '/owner/business', { shiftMinutes: 120 }, 'PATCH')).status).toBe(400);
    expect((await call(owner, '/owner/business', { shiftMinutes: 545 }, 'PATCH')).status).toBe(400);
    expect((await call(owner, '/owner/business', { overtimeRate: 1.5, shiftMinutes: 540 }, 'PATCH')).status).toBe(200);
    const r = await salaryRow(lastMonth);
    expect(r.overtimeMinor).toBe(expectedPay(360, 1.5));
    expect(r.netMinor).toBe(SALARY + r.overtimeMinor);
    // Staff can't change the shop's settings.
    expect((await call(staffJar, '/owner/business', { overtimeRate: 2 }, 'PATCH')).status).toBe(403);
  });

  it('a longer shift means less overtime; marking the long day a Half day takes its overtime away', async () => {
    expect((await call(owner, '/owner/business', { shiftMinutes: 600 }, 'PATCH')).status).toBe(200);
    expect((await grid(lastMonth)).find((d) => d.date === lastWork[4])!.overtimeMinutes).toBe(60); // 11h 10m − 10h -> 1h
    expect((await call(owner, '/owner/business', { shiftMinutes: 540 }, 'PATCH')).status).toBe(200);
    expect((await call(owner, '/owner/marks', { userId: staffId, date: lastWork[4], status: 'HalfDay' })).status).toBe(200);
    expect((await salaryRow(lastMonth)).overtimeMinutes).toBe(240);
    expect((await call(owner, '/owner/marks', { userId: staffId, date: lastWork[4], status: 'Clear' })).status).toBe(200);
    expect((await salaryRow(lastMonth)).overtimeMinutes).toBe(360);
  });

  it('saving the payslip fixes the overtime; a later rate change doesn’t touch it; PDF, Excel and audit show it', async () => {
    const saved = await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] });
    expect(saved.data.released).toBe(1);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { userId: staffId, month: lastMonth } });
    expect(slip).toMatchObject({ overtimeMinutes: 360, overtimeMinor: expectedPay(360, 1.5), netMinor: SALARY + expectedPay(360, 1.5) });
    expect((await call(owner, '/owner/business', { overtimeRate: 2 }, 'PATCH')).status).toBe(200);
    expect(await salaryRow(lastMonth)).toMatchObject({ overtimeMinutes: 360, overtimeMinor: slip.overtimeMinor, netMinor: slip.netMinor });
    const pdf = await fetch(`${base}/api/owner/payslips/${slip.id}.pdf`, { headers: { cookie: owner.cookie } });
    expect(pdf.status).toBe(200);
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString()).toBe('%PDF');
    const res = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
    const ws = wb.getWorksheet('Payslips')!;
    const head = ws.getRow(1).values as unknown[];
    const row = ws.getRow(2).values as unknown[];
    expect(row[head.indexOf('Overtime (hours)')]).toBe(6);
    expect(row[head.indexOf('Overtime pay (Rs)')]).toBe(slip.overtimeMinor / 100);
    const details = (await prisma.auditEvent.findMany({ where: { businessId } })).map((e) => e.detail);
    expect(details.some((d) => /overtime 6h ₹/.test(d))).toBe(true);
    expect(details.some((d) => /overtimeRate/.test(d))).toBe(true);
  });

  it('staff see this month’s overtime on My pay, and a punch on the weekly off is never late', async () => {
    // Runs last: makes today the weekly off and every time "late" (shift 00:00, no grace).
    const today = rules.todayIst();
    expect((await call(owner, '/owner/business', { latitude: 12.9, longitude: 77.6, weeklyOff: rules.weekday(today), shiftStart: '00:00', graceMinutes: 0 }, 'PATCH')).status).toBe(200);
    const p = await call<{ late: boolean }>(staffJar, '/me/punch', { kind: 'In', latitude: 12.9, longitude: 77.6, accuracy: 10 });
    expect(p.status).toBe(201);
    expect(p.data.late).toBe(false);
    // Put the In punch at 00:00 and add an Out at 23:30, so today is surely overtime whatever the clock says.
    await prisma.punch.updateMany({ where: { userId: staffId, date: today, kind: 'In' }, data: { time: '00:00' } });
    await prisma.punch.create({ data: { businessId, userId: staffId, date: today, kind: 'Out', time: '23:30' } });
    const pay = await call<{ overtime: { minutes: number; payMinor: number; rate: number } }>(staffJar, '/me/pay');
    expect(pay.data.overtime.minutes).toBe(1410); // all of it, on a day off
    expect(pay.data.overtime.rate).toBe(2);
    expect(pay.data.overtime.payMinor).toBeGreaterThan(0);
  });
});
