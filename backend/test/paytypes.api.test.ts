// End-to-end API test for daily and hourly pay (set on the staff form, checked, audited, worked out from attendance
// and punches, fixed on the saved payslip, shown to the person and in Excel), against a throwaway Postgres made just
// for this run (its own temp folder and port; never the dev database).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port block (see advances.api.test.ts), since test files run side by side.
const PORT = 45410 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-paytypes-test-'));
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

type Row = { userId: string; name: string; payType: string; payRateMinor: number; workedMinutes: number; grossMinor: number; paidDays: number; unpaidDays: number;
  unpaidDeductionMinor: number; overtimeMinutes: number; overtimeMinor: number; netMinor: number; released: boolean; payslipId: string | null };

describe('Daily and hourly pay, end to end', () => {
  const owner: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  const hariJar: Jar = { cookie: '' };
  let devi = ''; // ₹700 a day
  let hari = ''; // ₹100 an hour
  let businessId = '';
  let lastMonth = '';
  let work: string[] = [];

  const rows = async () => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${lastMonth}`)).data.rows;
  const row = async (id: string) => (await rows()).find((r) => r.userId === id)!;

  it('setup: the owner adds Devi paid by the day and Hari paid by the hour', async () => {
    lastMonth = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    work = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Rate Stores', name: 'Rani Owner', mobile: '9633333331', password: 'owner-pass-1' })).status).toBe(201);
    expect((await call(other, '/auth/signup', { businessName: 'Other Stores', name: 'Omar Other', mobile: '9633333332', password: 'other-pass-1' })).status).toBe(201);
    const d = await call<{ id: string }>(owner, '/owner/staff', { name: 'Devi Rao', mobile: '9666666661', monthlySalaryRupees: 700, payType: 'Daily', joiningDate: '2026-01-01' });
    expect(d.status).toBe(201);
    devi = d.data.id;
    const h = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Hari Das', mobile: '9666666662', monthlySalaryRupees: 100, payType: 'Hourly', joiningDate: '2026-01-01' });
    hari = h.data.id;
    await call(hariJar, '/auth/login', { mobile: '9666666662', password: h.data.tempPassword });
    expect((await call(hariJar, '/auth/password', { password: 'hari-pass-1' })).status).toBe(200);
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: devi } })).businessId;
    // Both work 09:00 to 18:00 every working day; Hari punches a 30-minute lunch, so he is paid 8½ hours a day.
    await prisma.punch.createMany({ data: work.flatMap((date) => [
      { businessId, userId: devi, date, kind: 'In', time: '09:00' }, { businessId, userId: devi, date, kind: 'Out', time: '18:00' },
      { businessId, userId: hari, date, kind: 'In', time: '09:00' }, { businessId, userId: hari, date, kind: 'LunchOut', time: '13:00' },
      { businessId, userId: hari, date, kind: 'LunchIn', time: '13:30' }, { businessId, userId: hari, date, kind: 'Out', time: '18:00' }]) });

    const people = (await call<{ people: { id: string; payType: string; monthlySalaryMinor: number }[] }>(owner, '/owner/staff')).data.people;
    expect(people.find((p) => p.id === devi)).toMatchObject({ payType: 'Daily', monthlySalaryMinor: 70_000 });
    expect(people.find((p) => p.id === hari)).toMatchObject({ payType: 'Hourly', monthlySalaryMinor: 10_000 });
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.add', detail: 'Devi Rao (paid ₹700 a day)' } })).not.toBeNull();
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.add', detail: 'Hari Das (paid ₹100 an hour)' } })).not.toBeNull();
  }, 30_000); // two sign-ups and two staff (bcrypt), while the other API suites run in parallel

  it('refuses a rate that looks like a monthly salary, an unknown pay type, and other businesses', async () => {
    const r1 = await call<{ error: string }>(owner, `/owner/staff/${devi}`, { monthlySalaryRupees: 18000 }, 'PATCH');
    expect(r1.status).toBe(400);
    expect(r1.data.error).toMatch(/looks like a monthly salary/);
    // Only a clearly monthly figure is refused (over ₹10,000 a day or ₹2,000 an hour).
    expect((await call(owner, `/owner/staff/${devi}`, { payType: 'Weekly' }, 'PATCH')).data.error).toBe('Pick how this person is paid: by the month, the day or the hour.');
    const r2 = await call<{ error: string }>(owner, '/owner/staff', { name: 'Big Rate', mobile: '9666666663', monthlySalaryRupees: 12000, payType: 'Hourly' });
    expect(r2.status).toBe(400);
    expect(await prisma.user.count({ where: { mobile: '9666666663' } })).toBe(0);
    expect((await call(other, `/owner/staff/${devi}`, { payType: 'Monthly' }, 'PATCH')).status).toBe(404);
    expect((await call(hariJar, `/owner/staff/${devi}`, { payType: 'Monthly' }, 'PATCH')).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: devi } }))).toMatchObject({ payType: 'Daily', monthlySalaryMinor: 70_000 });
  });

  it('works out the month: the day rate for each paid day, and the hours from the punches', async () => {
    const d = await row(devi);
    expect(d).toMatchObject({ payType: 'Daily', payRateMinor: 70_000, paidDays: work.length, unpaidDays: 0, workedMinutes: 0 });
    expect(d.grossMinor).toBe(70_000 * work.length);
    const h = await row(hari);
    expect(h).toMatchObject({ payType: 'Hourly', payRateMinor: 10_000, workedMinutes: work.length * 510, unpaidDays: 0, unpaidDeductionMinor: 0, overtimeMinutes: 0 });
    expect(h.grossMinor).toBe(Math.round((10_000 * work.length * 510) / 60));

    // Devi is marked absent one day: one day's rate comes off. Hari forgets to punch Out one day: that day pays nothing.
    expect((await call(owner, '/owner/marks', { userId: devi, date: work[2], status: 'Absent' })).status).toBeLessThan(300);
    await prisma.punch.deleteMany({ where: { userId: hari, date: work[3], kind: 'Out' } });
    const d2 = await row(devi);
    expect(d2.grossMinor - d2.unpaidDeductionMinor).toBe(70_000 * (work.length - 1));
    expect((await row(hari)).workedMinutes).toBe((work.length - 1) * 510);
    // Hari stays two hours late one day: past the 9-hour shift is overtime (1 hour 30 at the normal rate, the
    // business's overtime being "record only"), never paid twice.
    await prisma.punch.updateMany({ where: { userId: hari, date: work[4], kind: 'Out' }, data: { time: '20:00' } });
    const h3 = await row(hari);
    expect(h3.overtimeMinutes).toBe(120);
    expect(h3.workedMinutes).toBe((work.length - 1) * 510 + 120);
    expect(h3.grossMinor + h3.overtimeMinor).toBe(Math.round((10_000 * h3.workedMinutes) / 60));
  });

  it('a change of pay is audited in words; the saved payslip keeps the old pay type and rate', async () => {
    const r = await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [devi, hari] });
    expect(r.data.released).toBe(2);
    const slip = await prisma.payslip.findUniqueOrThrow({ where: { userId_month: { userId: hari, month: lastMonth } } });
    expect(slip).toMatchObject({ payType: 'Hourly', payRateMinor: 10_000, workedMinutes: (work.length - 1) * 510 + 120 });
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'payslip.release', detail: { contains: `(${work.length - 1} days at ₹700 a day)` } } })).not.toBeNull();
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'payslip.release', detail: { contains: 'at ₹100 an hour)' } } })).not.toBeNull();

    // Hari moves to a monthly salary afterwards: last month's saved row doesn't move.
    const before = await row(hari);
    expect((await call(owner, `/owner/staff/${hari}`, { payType: 'Monthly', monthlySalaryRupees: 15000 }, 'PATCH')).status).toBe(200);
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.edit', detail: 'Hari Das (pay ₹100 an hour → ₹15,000 a month)' } })).not.toBeNull();
    expect(await row(hari)).toMatchObject({ released: true, payType: 'Hourly', payRateMinor: 10_000, netMinor: before.netMinor });
    // Saving without a pay change writes no pay note.
    expect((await call(owner, `/owner/staff/${hari}`, { name: 'Hari Das' }, 'PATCH')).status).toBe(200);
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.edit', detail: 'Hari Das' } })).not.toBeNull();

    // The PDF opens; Hari sees his pay type on My pay.
    const pdf = await fetch(`${base}/api/owner/payslips/${slip.id}.pdf`, { headers: { cookie: owner.cookie } });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toMatch(/pdf/);
    const me = (await call<{ payType: string; monthlyMinor: number }>(hariJar, '/me/pay')).data;
    expect(me).toMatchObject({ payType: 'Monthly', monthlyMinor: 1_500_000 });
  });

  it('Excel: the Staff sheet says how each person is paid, and Payslips the type, rate and hours', async () => {
    const xlsx = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as ArrayBuffer);
    const sheetRows = (name: string) => wb.getWorksheet(name)!.getSheetValues().slice(1).map((r) => (r as unknown[]).slice(1));
    const [staffHead, ...staff] = sheetRows('Staff');
    expect(staffHead[4]).toBe('Pay (Rs)');
    expect(staffHead[12]).toBe('Paid by');
    expect(staff.find((r) => r[0] === 'Devi Rao')![4]).toBe(700);
    expect(staff.find((r) => r[0] === 'Devi Rao')![12]).toBe('Day');
    expect(staff.find((r) => r[0] === 'Hari Das')![12]).toBe('Month');
    const [slipHead, ...slips] = sheetRows('Payslips');
    expect(slipHead.slice(18, 21)).toEqual(['Paid by', 'Rate (Rs)', 'Hours paid']);
    expect(slips.find((r) => r[1] === 'Hari Das')!.slice(18, 21)).toEqual(['Hour', 100, ((work.length - 1) * 510 + 120) / 60]);
    expect(slips.find((r) => r[1] === 'Devi Rao')!.slice(18, 20)).toEqual(['Day', 700]);
  });
});
