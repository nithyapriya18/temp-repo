// End-to-end API test for half days (owner's Half day mark and half-day leave), against a throwaway Postgres
// made just for this run (its own temp folder and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port block (see advances.api.test.ts). It used to be 54340-54348, which includes the dev database's :54341.
const PORT = 45340 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-halfdays-test-'));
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

type Row = { userId: string; workingDays: number; paidDays: number; unpaidDays: number; unpaidDeductionMinor: number; netMinor: number };
type Bal = { id: string; name: string; used: number; pending: number; left: number };
type LeaveView = { id: string; days: number; halfDay: boolean; status: string };

describe('half days, end to end', () => {
  const owner: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  let staffId = '';
  let businessId = '';
  let lastMonth = '', next = '';
  let lastWork: string[] = [], nextWork: string[] = [];
  let casual = '', unpaidType = '';
  let halfLeaveId = '';
  const SALARY = 2_400_000; // ₹24,000: below the professional tax line, so net = gross − cuts

  const salaryRow = async (month: string) => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${month}`)).data.rows.find((r) => r.userId === staffId)!;
  // Balances for the year of next month's leave (in December, next month is a new leave year).
  const casualBalance = async () => (await call<{ balances: Bal[] }>(owner, `/owner/leaves/balances/${staffId}?date=${nextWork[0]}`)).data.balances.find((b) => b.id === casual)!;

  it('owner signs up and adds staff who was present every working day last month', async () => {
    const thisMonth = rules.todayIst().slice(0, 7);
    lastMonth = rules.nextMonth(thisMonth, -1);
    next = rules.nextMonth(thisMonth);
    lastWork = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    // Next month's working days, within one calendar year (leave can't cross 31 Dec).
    nextWork = rules.datesOfMonth(next).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Half Day Stores', name: 'Hari Owner', mobile: '9611111111', password: 'owner-pass-1' })).status).toBe(201);
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Lata Menon', mobile: '9622222222', monthlySalaryRupees: 24000, joiningDate: '2026-01-01' });
    staffId = add.data.id;
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: staffId } })).businessId;
    await call(staffJar, '/auth/login', { mobile: '9622222222', password: add.data.tempPassword });
    expect((await call(staffJar, '/auth/password', { password: 'lata-pass-1' })).status).toBe(200);
    await prisma.dayMark.createMany({ data: lastWork.map((date) => ({ businessId, userId: staffId, date, status: 'Present', byUserId: staffId })) });
    const types = (await call<{ types: { id: string; name: string }[] }>(owner, '/owner/leave-types')).data.types;
    casual = types.find((t) => t.name === 'Casual')!.id;
    unpaidType = types.find((t) => t.name === 'Unpaid')!.id;
    const r = await salaryRow(lastMonth);
    expect(r).toMatchObject({ workingDays: lastWork.length, unpaidDays: 0, netMinor: SALARY });
  });

  it('the owner marks a half day: it shows on the grid and costs exactly half a day’s pay', async () => {
    const m = await call(owner, '/owner/marks', { userId: staffId, date: lastWork[3], status: 'HalfDay', note: 'Left at lunch' });
    expect(m.status).toBe(200);
    const grid = await call<{ people: { days: { date: string; status: string }[] }[] }>(owner, `/owner/month?month=${lastMonth}`);
    expect(grid.data.people[0].days.find((d) => d.date === lastWork[3])!.status).toBe('HalfDay');
    const r = await salaryRow(lastMonth);
    expect(r.paidDays).toBe(lastWork.length - 0.5);
    expect(r.unpaidDays).toBe(0.5);
    expect(r.unpaidDeductionMinor).toBe(Math.round(SALARY * 0.5 / lastWork.length));
    expect(r.netMinor).toBe(SALARY - r.unpaidDeductionMinor);
    // A mark that isn't one of the owner's choices is refused.
    expect((await call(owner, '/owner/marks', { userId: staffId, date: lastWork[4], status: 'Quarter' })).status).toBe(400);
  });

  it('staff ask for half-day Casual leave: it uses half a day, and two dates can’t be a half day', async () => {
    const wide = await call<{ error: string }>(staffJar, '/me/leaves', { leaveTypeId: casual, fromDate: nextWork[2], toDate: nextWork[3], halfDay: true, reason: 'Bank work' });
    expect(wide.status).toBe(400);
    expect(wide.data.error).toMatch(/half day is one day/);
    expect(await prisma.leaveRequest.count({ where: { userId: staffId } })).toBe(0);
    const r = await call<{ id: string; days: number; unpaidDays: number }>(staffJar, '/me/leaves', { leaveTypeId: casual, fromDate: nextWork[2], toDate: nextWork[2], halfDay: true, reason: 'Bank work' });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ days: 0.5, unpaidDays: 0 });
    halfLeaveId = r.data.id;
    const mine = await call<{ leaves: LeaveView[] }>(staffJar, '/me/leaves');
    expect(mine.data.leaves.find((l) => l.id === halfLeaveId)).toMatchObject({ days: 0.5, halfDay: true, status: 'Requested' });
    expect((await casualBalance()).pending).toBe(0.5);
    // The owner sees it waiting as half a day too.
    const own = await call<{ requests: LeaveView[] }>(owner, '/owner/leaves');
    expect(own.data.requests.find((l) => l.id === halfLeaveId)).toMatchObject({ days: 0.5, halfDay: true });
  });

  it('approving writes one half Leave mark; the balance drops by half a day, salary isn’t cut, and punching stays open', async () => {
    const a = await call<{ days: number; unpaidDays: number }>(owner, `/owner/leaves/${halfLeaveId}/decide`, { approve: true });
    expect(a.status).toBe(200);
    expect(a.data).toMatchObject({ days: 0.5, unpaidDays: 0 });
    const marks = await prisma.dayMark.findMany({ where: { leaveRequestId: halfLeaveId } });
    expect(marks).toHaveLength(1);
    expect(marks[0]).toMatchObject({ date: nextWork[2], status: 'Leave', half: true, leaveTypeId: casual });
    const bal = await casualBalance();
    expect(bal).toMatchObject({ used: 0.5, pending: 0, left: 11.5 });
    const grid = await call<{ people: { days: { date: string; status: string; half?: boolean }[] }[] }>(owner, `/owner/month?month=${next}`);
    expect(grid.data.people[0].days.find((d) => d.date === nextWork[2])).toMatchObject({ status: 'Leave', half: true });
    expect((await salaryRow(next)).unpaidDays).toBe(0);
  });

  it('half-day unpaid leave recorded by the owner cuts half a day', async () => {
    const r = await call<{ days: number; unpaidDays: number }>(owner, '/owner/leaves', { userId: staffId, leaveTypeId: unpaidType, fromDate: lastWork[6], toDate: lastWork[6], halfDay: true, reason: 'Personal work' });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ days: 0.5, unpaidDays: 0.5 });
    const row = await salaryRow(lastMonth);
    expect(row.unpaidDays).toBe(1);
    expect(row.paidDays).toBe(lastWork.length - 1);
    expect(row.unpaidDeductionMinor).toBe(Math.round(SALARY / lastWork.length));
    // Two dates as a half day are refused here too.
    expect((await call(owner, '/owner/leaves', { userId: staffId, leaveTypeId: casual, fromDate: lastWork[8], toDate: lastWork[9], halfDay: true })).status).toBe(400);
  });

  it('when 0.5 day of Casual is left, a full day of Casual is half paid', async () => {
    // Allow 1 Casual day a year; the approved half day next month uses 0.5, so a full day after it has 0.5 left.
    expect((await call(owner, `/owner/leave-types/${casual}`, { paidDaysPerYear: 1 }, 'PATCH')).status).toBe(200);
    expect((await casualBalance()).left).toBe(0.5);
    const r = await call<{ days: number; unpaidDays: number }>(owner, '/owner/leaves', { userId: staffId, leaveTypeId: casual, fromDate: nextWork[5], toDate: nextWork[5] });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ days: 1, unpaidDays: 0.5 });
    expect((await salaryRow(next)).unpaidDays).toBe(0.5);
    await call(owner, `/owner/leave-types/${casual}`, { paidDaysPerYear: 12 }, 'PATCH');
  });

  it('a hand mark over a half-day leave day replaces it, and is no longer half', async () => {
    expect((await call(owner, '/owner/marks', { userId: staffId, date: nextWork[2], status: 'Leave' })).status).toBe(200);
    const m = await prisma.dayMark.findUniqueOrThrow({ where: { userId_date: { userId: staffId, date: nextWork[2] } } });
    expect(m).toMatchObject({ status: 'Leave', half: false, leaveRequestId: null });
  });

  it('saving last month’s payslip keeps the half days; the month is then locked; PDF and Excel show 0.5s', async () => {
    const saved = await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] });
    expect(saved.data.released).toBe(1);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { userId: staffId, month: lastMonth } });
    expect(slip).toMatchObject({ paidDays: lastWork.length - 1, unpaidDays: 1 });
    expect((await call(owner, '/owner/marks', { userId: staffId, date: lastWork[10], status: 'HalfDay' })).status).toBe(409);
    expect((await call(owner, '/owner/leaves', { userId: staffId, leaveTypeId: casual, fromDate: lastWork[12], toDate: lastWork[12], halfDay: true })).status).toBe(409);
    const pdf = await fetch(`${base}/api/owner/payslips/${slip.id}.pdf`, { headers: { cookie: owner.cookie } });
    expect(pdf.status).toBe(200);
    expect(Buffer.from(await pdf.arrayBuffer()).subarray(0, 4).toString()).toBe('%PDF');
    const res = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
    const pay = wb.getWorksheet('Payslips')!.getRow(2).values as unknown[];
    expect(pay[4]).toBe(lastWork.length - 1);
    expect(pay[5]).toBe(1);
    const marks = wb.getWorksheet('Owner marks')!.getColumn(3).values;
    expect(marks).toContain('Half day');
    expect(marks).toContain('Leave (half day)');
    const leaveDays = wb.getWorksheet('Leave')!.getColumn(6).values.slice(2);
    expect(leaveDays).toContain(0.5);
    const details = (await prisma.auditEvent.findMany({ where: { businessId } })).map((e) => e.detail);
    expect(details.some((d) => /half day/.test(d))).toBe(true);
    expect(details.some((d) => /HalfDay/.test(d))).toBe(true);
  });

  it('on a half-day leave day, staff can still punch in, and coming in late isn’t called late', async () => {
    // Runs last: it moves the weekly off away from today and makes every punch time "late" (shift 00:00, no grace).
    const today = rules.todayIst();
    expect((await call(owner, '/owner/business', { latitude: 12.9, longitude: 77.6, weeklyOff: (rules.weekday(today) + 1) % 7, shiftStart: '00:00', graceMinutes: 0 }, 'PATCH')).status).toBe(200);
    expect((await call(owner, '/owner/leaves', { userId: staffId, leaveTypeId: casual, fromDate: today, toDate: today, halfDay: true, reason: 'Morning at the doctor' })).status).toBe(201);
    const t = await call<{ next: string | null; mark: string; markHalf: boolean }>(staffJar, '/me/today');
    expect(t.data).toMatchObject({ next: 'In', mark: 'Leave', markHalf: true });
    const p = await call<{ late: boolean }>(staffJar, '/me/punch', { kind: 'In', latitude: 12.9, longitude: 77.6, accuracy: 10 });
    expect(p.status).toBe(201);
    expect(p.data.late).toBe(false);
  });
});
