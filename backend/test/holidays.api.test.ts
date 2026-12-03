// End-to-end API test for business holidays, against a throwaway Postgres made just for this run
// (its own temp folder and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port range (advances 5439x, leaves 5438x, claims 5437x, billing 5436x), since test files run side by side.
const PORT = 54350 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-holidays-test-'));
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

type Hol = { id: string; date: string; name: string; locked: boolean };
type Row = { userId: string; workingDays: number; paidDays: number; unpaidDays: number; unpaidDeductionMinor: number; grossMinor: number; netMinor: number };

describe('holidays, end to end', () => {
  const owner: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  let staffId = '';
  let businessId = '';
  let lastMonth = '', next = '';
  let lastWork: string[] = [], nextWork: string[] = [];
  let lastHoliday: Hol;

  const salaryRow = async (month: string) => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${month}`)).data.rows.find((r) => r.userId === staffId)!;
  const list = async (year: string) => (await call<{ holidays: Hol[]; nationalMissing: { date: string; name: string }[] }>(owner, `/owner/holidays?year=${year}`)).data;

  it('owner signs up and adds staff; there are no holidays yet, and the three national ones are offered', async () => {
    const thisMonth = rules.todayIst().slice(0, 7);
    lastMonth = rules.nextMonth(thisMonth, -1);
    next = rules.nextMonth(thisMonth);
    lastWork = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    nextWork = rules.datesOfMonth(next).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Holiday Stores', name: 'Hema Owner', mobile: '9711111111', password: 'owner-pass-1' })).status).toBe(201);
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Suresh Rao', mobile: '9722222222', monthlySalaryRupees: 24000, joiningDate: '2026-01-01' });
    staffId = add.data.id;
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: staffId } })).businessId;
    await call(staffJar, '/auth/login', { mobile: '9722222222', password: add.data.tempPassword });
    expect((await call(staffJar, '/auth/password', { password: 'suresh-pass-1' })).status).toBe(200);
    const l = await list(next.slice(0, 4));
    expect(l.holidays).toEqual([]);
    expect(l.nationalMissing.map((h) => h.name)).toEqual(['Republic Day', 'Independence Day', 'Gandhi Jayanti']);
  });

  it('a holiday last month leaves the working day count one lower, and is paid', async () => {
    // Present on every working day last month except the holiday (shop shut), and absent on one day.
    const holiday = lastWork[4];
    const absent = lastWork[6];
    await prisma.dayMark.createMany({ data: lastWork.filter((d) => d !== holiday && d !== absent).map((date) => ({ businessId, userId: staffId, date, status: 'Present', byUserId: staffId })) });
    const before = await salaryRow(lastMonth);
    // Without the holiday that day reads as Absent: two unpaid days.
    expect(before.unpaidDays).toBe(2);
    const r = await call(owner, '/owner/holidays', { date: holiday, name: 'Diwali' });
    expect(r.status).toBe(201);
    const after = await salaryRow(lastMonth);
    expect(after.workingDays).toBe(lastWork.length - 1);
    expect(after.unpaidDays).toBe(1);
    expect(after.unpaidDeductionMinor).toBe(Math.round(2_400_000 / (lastWork.length - 1)));
    lastHoliday = (await list(lastMonth.slice(0, 4))).holidays.find((h) => h.date === holiday)!;
    expect(lastHoliday).toMatchObject({ name: 'Diwali', locked: false });
    // The month grid and the day board show it.
    const grid = await call<{ people: { id: string; days: { date: string; status: string; holiday?: string }[] }[] }>(owner, `/owner/month?month=${lastMonth}`);
    expect(grid.data.people[0].days.find((d) => d.date === holiday)).toMatchObject({ status: 'Holiday', holiday: 'Diwali' });
    const day = await call<{ holiday: string | null; people: { status: string }[] }>(owner, `/owner/today?date=${holiday}`);
    expect(day.data.holiday).toBe('Diwali');
    expect(day.data.people[0].status).toBe('Holiday');
  });

  it('two holidays on one day, an impossible date, and a missing name are refused', async () => {
    expect((await call(owner, '/owner/holidays', { date: lastHoliday.date, name: 'Again' })).status).toBe(409);
    expect((await call(owner, '/owner/holidays', { date: '2026-02-30', name: 'Not a day' })).status).toBe(400);
    expect((await call(owner, '/owner/holidays', { date: nextWork[2], name: '' })).status).toBe(400);
    expect(await prisma.holiday.count({ where: { businessId } })).toBe(1);
  });

  it('leave asked across a holiday counts one day fewer, and leave on only a holiday is refused', async () => {
    const holiday = nextWork[3];
    expect((await call(owner, '/owner/holidays', { date: holiday, name: 'Ugadi' })).status).toBe(201);
    const types = (await call<{ types: { id: string; name: string }[] }>(owner, '/owner/leave-types')).data.types;
    const casual = types.find((t) => t.name === 'Casual')!.id;
    const only = await call<{ error: string }>(staffJar, '/me/leaves', { leaveTypeId: casual, fromDate: holiday, toDate: holiday, reason: 'Festival' });
    expect(only.status).toBe(400);
    expect(only.data.error).toMatch(/holidays/);
    const r = await call<{ id: string; days: number }>(staffJar, '/me/leaves', { leaveTypeId: casual, fromDate: nextWork[2], toDate: nextWork[4], reason: 'Family function' });
    expect(r.status).toBe(201);
    expect(r.data.days).toBe(2);
    // Staff see the holiday dates (for counting days on the phone) and the next holiday on My day.
    expect((await call<{ holidays: string[] }>(staffJar, '/me/leaves')).data.holidays).toContain(holiday);
    const today = await call<{ nextHoliday: { date: string; name: string } | null }>(staffJar, '/me/today');
    expect(today.data.nextHoliday).toMatchObject({ date: holiday, name: 'Ugadi' });
    // Approving writes no Leave mark on the holiday.
    expect((await call(owner, `/owner/leaves/${r.data.id}/decide`, { approve: true })).status).toBe(200);
    const marks = await prisma.dayMark.findMany({ where: { leaveRequestId: r.data.id } });
    expect(marks.map((m) => m.date).sort()).toEqual([nextWork[2], nextWork[4]]);
  });

  it('adding a holiday on a day someone has approved leave keeps the leave and says so', async () => {
    const r = await call<{ added: number; onLeave: number }>(owner, '/owner/holidays', { date: nextWork[4], name: 'Local festival' });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ added: 1, onLeave: 1 });
    const grid = await call<{ people: { days: { date: string; status: string }[] }[] }>(owner, `/owner/month?month=${next}`);
    expect(grid.data.people[0].days.find((d) => d.date === nextWork[4])!.status).toBe('Leave');
  });

  it('“Add national holidays” adds only the missing ones, once', async () => {
    const year = next.slice(0, 4);
    const a = await call<{ added: number }>(owner, '/owner/holidays/national', { year });
    expect(a.data.added).toBe(3);
    const b = await call<{ added: number }>(owner, '/owner/holidays/national', { year });
    expect(b.data.added).toBe(0);
    expect((await list(year)).nationalMissing).toEqual([]);
  });

  it('staff can’t change holidays, and another business can’t see or remove them', async () => {
    expect((await call(staffJar, '/owner/holidays')).status).toBe(403);
    expect((await call(staffJar, '/owner/holidays', { date: nextWork[8], name: 'Mine' })).status).toBe(403);
    expect((await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Omar Owner', mobile: '9733333333', password: 'owner-pass-2' })).status).toBe(201);
    expect((await call<{ holidays: Hol[] }>(other, `/owner/holidays?year=${lastMonth.slice(0, 4)}`)).data.holidays).toEqual([]);
    expect((await call(other, `/owner/holidays/${lastHoliday.id}`, undefined, 'DELETE')).status).toBe(404);
    expect(await prisma.holiday.findUnique({ where: { id: lastHoliday.id } })).not.toBeNull();
  });

  it('once last month’s payslip is saved, its holidays are locked: no adding, no removing', async () => {
    const saved = await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] });
    expect(saved.data.released).toBe(1);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { userId: staffId, month: lastMonth } });
    expect(slip.workingDays).toBe(lastWork.length - 1);
    expect((await list(lastMonth.slice(0, 4))).holidays.find((h) => h.id === lastHoliday.id)!.locked).toBe(true);
    expect((await call(owner, `/owner/holidays/${lastHoliday.id}`, undefined, 'DELETE')).status).toBe(409);
    expect((await call(owner, '/owner/holidays', { date: lastWork[10], name: 'Too late' })).status).toBe(409);
    expect(await prisma.holiday.count({ where: { businessId, date: lastWork[10] } })).toBe(0);
  });

  it('an open month’s holiday can be removed; every change is in the audit log; Excel has a Holidays sheet', async () => {
    const h = (await list(next.slice(0, 4))).holidays.find((x) => x.name === 'Ugadi')!;
    expect((await call(owner, `/owner/holidays/${h.id}`, undefined, 'DELETE')).status).toBe(200);
    expect((await call(owner, `/owner/holidays/${h.id}`, undefined, 'DELETE')).status).toBe(404);
    const actions = (await prisma.auditEvent.findMany({ where: { businessId } })).map((e) => e.action);
    expect(actions).toContain('holiday.add');
    expect(actions).toContain('holiday.remove');
    const res = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as never);
    const ws = wb.getWorksheet('Holidays')!;
    expect(ws.getRow(1).values).toEqual([undefined, 'Date', 'Holiday']);
    const names = ws.getColumn(2).values.slice(2);
    expect(names).toContain('Diwali');
    expect(names).not.toContain('Ugadi');
  });
});
