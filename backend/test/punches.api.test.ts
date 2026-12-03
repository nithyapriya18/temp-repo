// End-to-end API test for owner punch corrections (fix or add a day's In/Lunch/Out times with a reason, audited,
// locked once that month's payslip is saved), against a throwaway Postgres made just for this run (its own temp
// folder and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port range (advances 5439x, leaves 5438x, claims 5437x, billing 5436x, holidays 5435x, half days 5434x, overtime 5433x).
const PORT = 54320 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-punches-test-'));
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

type Row = { userId: string; workingDays: number; paidDays: number; unpaidDays: number; overtimeMinutes: number; overtimeMinor: number; netMinor: number };
type GridDay = { date: string; status: string; overtimeMinutes?: number };
const put = (jar: Jar, body: unknown) => call(jar, '/owner/punches', body, 'PUT');

describe('owner punch corrections, end to end', () => {
  const owner: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  let staffId = '';
  let businessId = '';
  let lastMonth = '';
  let lastWork: string[] = [];
  let forgot = ''; // came in late, forgot to punch Out
  let missed = ''; // phone was dead all day: no punches
  const SALARY = 2_250_000;

  const salaryRow = async () => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${lastMonth}`)).data.rows.find((r) => r.userId === staffId)!;
  const day = async (date: string) => (await call<{ people: { id: string; days: GridDay[] }[] }>(owner, `/owner/month?month=${date.slice(0, 7)}`)).data.people.find((p) => p.id === staffId)!.days.find((d) => d.date === date)!;
  const punchCount = () => prisma.punch.count({ where: { userId: staffId } });

  it('setup: one late day with no Out and one day with no punches at all', async () => {
    lastMonth = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    lastWork = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    [forgot, missed] = [lastWork[2], lastWork[5]];
    expect((await call(owner, '/auth/signup', { businessName: 'Punch Fix Stores', name: 'Pooja Owner', mobile: '9622222222', password: 'owner-pass-1' })).status).toBe(201);
    expect((await call(other, '/auth/signup', { businessName: 'Someone Else', name: 'Sam Else', mobile: '9611111111', password: 'other-pass-1' })).status).toBe(201);
    expect((await call(owner, '/owner/business', { overtimeRate: 1.5 }, 'PATCH')).status).toBe(200);
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Lakshmi Iyer', mobile: '9655555555', monthlySalaryRupees: 22500, joiningDate: '2026-01-01' });
    staffId = add.data.id;
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: staffId } })).businessId;
    await call(staffJar, '/auth/login', { mobile: '9655555555', password: add.data.tempPassword });
    expect((await call(staffJar, '/auth/password', { password: 'lakshmi-pass-1' })).status).toBe(200);
    const punches = lastWork.filter((d) => d !== missed).flatMap((date) => date === forgot
      ? [{ businessId, userId: staffId, date, kind: 'In', time: '10:30', distanceMeters: 12, lateReason: 'Bus broke down' }]
      : [{ businessId, userId: staffId, date, kind: 'In', time: '09:30', distanceMeters: 12 }, { businessId, userId: staffId, date, kind: 'Out', time: '18:30', distanceMeters: 12 }]);
    await prisma.punch.createMany({ data: punches });
    expect((await day(forgot)).status).toBe('Late');
    expect((await day(missed)).status).toBe('Absent');
    expect(await salaryRow()).toMatchObject({ unpaidDays: 1, overtimeMinutes: 0 });
  });

  it('bad fixes are refused and change nothing', async () => {
    const before = await punchCount();
    const ok = { userId: staffId, date: forgot, times: { In: '09:30', Out: '18:30' }, reason: 'Forgot to punch out' };
    expect((await put(owner, { ...ok, reason: '' })).status).toBe(400);
    expect((await put(owner, { ...ok, reason: '..' })).status).toBe(400);
    const order = await put(owner, { ...ok, times: { In: '09:30', Out: '09:00' } });
    expect(order.status).toBe(400);
    expect(order.data.error).toMatch(/after In/);
    expect((await put(owner, { ...ok, times: { Out: '18:30' } })).status).toBe(400);
    expect((await put(owner, { ...ok, times: { In: '25:00' } })).status).toBe(400);
    expect((await put(owner, { ...ok, date: rules.addDays(rules.todayIst(), 1) })).status).toBe(400);
    expect((await put(owner, { ...ok, date: '2026-02-30' })).status).toBe(400);
    expect((await put(owner, { ...ok, date: '2025-12-15' })).status).toBe(400); // before joining
    const same = await put(owner, { ...ok, times: { In: '10:30' } });
    expect(same.status).toBe(400);
    expect(same.data.error).toBe('Nothing changed.');
    // Staff can't use it; another business can't see or touch this person.
    expect((await put(staffJar, ok)).status).toBe(403);
    expect((await put(other, ok)).status).toBe(404);
    expect((await call(other, `/owner/punches?userId=${staffId}&date=${forgot}`)).status).toBe(404);
    expect(await punchCount()).toBe(before);
  });

  it('fixing the late day: In moved, Out added; it is no longer late, overtime follows, and the phone time is kept', async () => {
    const r = await put(owner, { userId: staffId, date: forgot, times: { In: '09:30', Out: '20:30' }, reason: 'Phone clock was wrong; stayed for stock count' });
    expect(r.status).toBe(200);
    expect(r.data.changes).toEqual([{ kind: 'In', from: '10:30', to: '09:30' }, { kind: 'Out', from: null, to: '20:30' }]);
    expect(await day(forgot)).toMatchObject({ status: 'Present', overtimeMinutes: 120 });
    const rows = await prisma.punch.findMany({ where: { userId: staffId, date: forgot }, orderBy: { kind: 'asc' } });
    const ownerId = (await prisma.user.findFirstOrThrow({ where: { businessId, role: 'Owner' } })).id;
    expect(rows.find((p) => p.kind === 'In')).toMatchObject({ time: '09:30', originalTime: '10:30', editedByUserId: ownerId, distanceMeters: 12, lateReason: 'Bus broke down' });
    expect(rows.find((p) => p.kind === 'Out')).toMatchObject({ time: '20:30', originalTime: null, editedByUserId: ownerId, distanceMeters: null });
    const view = await call<{ locked: boolean; punches: { kind: string; time: string | null; fixed: boolean; originalTime: string | null }[] }>(owner, `/owner/punches?userId=${staffId}&date=${forgot}`);
    expect(view.data.locked).toBe(false);
    expect(view.data.punches.map((p) => [p.kind, p.time, p.fixed, p.originalTime])).toEqual([['In', '09:30', true, '10:30'], ['LunchOut', null, false, null], ['LunchIn', null, false, null], ['Out', '20:30', true, null]]);
    const board = await call<{ people: { id: string; fixed: string[]; status: string }[] }>(owner, `/owner/today?date=${forgot}`);
    expect(board.data.people.find((p) => p.id === staffId)).toMatchObject({ status: 'Present', fixed: ['In', 'Out'] });
  });

  it('adding a whole day for someone whose phone died turns Absent into Present and pays the day', async () => {
    expect((await put(owner, { userId: staffId, date: missed, times: { In: '09:30', LunchOut: '13:00', LunchIn: '13:45', Out: '18:30' }, reason: 'Phone died; was in all day' })).status).toBe(200);
    expect((await day(missed)).status).toBe('Present');
    const r = await salaryRow();
    expect(r).toMatchObject({ unpaidDays: 0, paidDays: lastWork.length, overtimeMinutes: 120 });
    expect(r.overtimeMinor).toBe(Math.round((SALARY * 120 * 1.5) / (lastWork.length * 540)));
    expect(r.netMinor).toBe(SALARY + r.overtimeMinor);
  });

  it('a second fix keeps the first phone time; removing the Out removes that day’s overtime', async () => {
    expect((await put(owner, { userId: staffId, date: forgot, times: { In: '09:35', Out: null }, reason: 'Out was a mistake, not sure when she left' })).status).toBe(200);
    const inP = await prisma.punch.findFirstOrThrow({ where: { userId: staffId, date: forgot, kind: 'In' } });
    expect(inP).toMatchObject({ time: '09:35', originalTime: '10:30' });
    expect(await prisma.punch.count({ where: { userId: staffId, date: forgot, kind: 'Out' } })).toBe(0);
    expect((await day(forgot)).overtimeMinutes).toBeUndefined();
    expect((await salaryRow()).overtimeMinutes).toBe(0);
    // Back from lunch without Lunch out is refused even when the rest is fine.
    expect((await put(owner, { userId: staffId, date: forgot, times: { In: '09:35', LunchIn: '14:00' }, reason: 'testing order' })).status).toBe(400);
  });

  it('today: the owner can add an In the staff member forgot; their phone shows it as set by the owner and moves on to lunch', async () => {
    const today = rules.todayIst();
    const now = rules.timeNowIst();
    if (now < '00:01') return; // the first minute of the day has no past time to use
    expect((await put(owner, { userId: staffId, date: today, times: { In: '00:00' }, reason: 'Came in, phone had no data' })).status).toBe(200);
    const me = await call<{ next: string | null; punches: Record<string, { time: string; fixedByOwner: boolean }> }>(staffJar, '/me/today');
    expect(me.data.punches.In).toMatchObject({ time: '00:00', fixedByOwner: true });
    expect(me.data.next).toBe('LunchOut');
    if (now < '23:59') expect((await put(owner, { userId: staffId, date: today, times: { In: '00:00', Out: '23:59' }, reason: 'too early' })).data.error).toMatch(/later than now/);
  });

  it('once the payslip is saved the day is locked; the audit log and Excel show who changed what and why', async () => {
    expect((await call(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] })).status).toBe(200);
    const locked = await put(owner, { userId: staffId, date: missed, times: { In: '09:00', Out: '18:30' }, reason: 'late change' });
    expect(locked.status).toBe(409);
    expect((await call<{ locked: boolean }>(owner, `/owner/punches?userId=${staffId}&date=${missed}`)).data.locked).toBe(true);
    expect((await prisma.punch.findFirstOrThrow({ where: { userId: staffId, date: missed, kind: 'In' } })).time).toBe('09:30');
    const details = (await prisma.auditEvent.findMany({ where: { businessId, action: 'punch.fix' }, orderBy: { createdAt: 'asc' } })).map((e) => e.detail);
    expect(details[0]).toBe(`Lakshmi Iyer ${forgot}: In 10:30 → 09:30; Out added 20:30 (Phone clock was wrong; stayed for stock count)`);
    expect(details).toContain(`Lakshmi Iyer ${forgot}: In 09:30 → 09:35; Out 20:30 removed (Out was a mistake, not sure when she left)`);
    const xlsx = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    expect(xlsx.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Punches')!;
    expect(ws.getRow(1).values).toEqual(expect.arrayContaining(['Fixed by', 'Punched on phone at', 'Why fixed']));
    const rows = ws.getSheetValues().slice(2).map((r) => (r as unknown[]).slice(1));
    expect(rows).toContainEqual([forgot, 'Lakshmi Iyer', 'In', '09:35', 12, 'Bus broke down', 'Pooja Owner', '10:30', 'Out was a mistake, not sure when she left']);
    expect(rows).toContainEqual([missed, 'Lakshmi Iyer', 'Out', '18:30', '', '', 'Pooja Owner', 'Added by owner', 'Phone died; was in all day']);
  });
});
