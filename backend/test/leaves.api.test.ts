// End-to-end API test for leaves, against a throwaway Postgres made just for this run
// (its own temp folder and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port block (see advances.api.test.ts), since test files run side by side.
const PORT = 45380 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-leave-test-'));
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
  await pg.createDatabase('rollcall_leave_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_leave_test`;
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

type Type = { id: string; name: string; paid: boolean; paidDaysPerYear: number; isDefault: boolean };
type Bal = { id: string; name: string; allowance: number; used: number; pending: number; left: number };
type Row = { userId: string; unpaidDays: number; unpaidDeductionMinor: number; grossMinor: number; netMinor: number; professionalTaxMinor: number; workingDays: number };

describe('leaves, end to end', () => {
  const owner: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  let staffId = '';
  let types: Record<string, Type> = {};
  let lastMonth = '', next = '';
  let lastWork: string[] = [], nextWork: string[] = [];

  const salaryRow = async (month: string) => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${month}`)).data.rows.find((r) => r.userId === staffId)!;
  const balance = async (date: string, name: string) => (await call<{ balances: Bal[] }>(owner, `/owner/leaves/balances/${staffId}?date=${date}`)).data.balances.find((b) => b.name === name)!;

  it('owner signs up, adds staff, and gets Casual, Sick and Unpaid leave types', async () => {
    const thisMonth = rules.todayIst().slice(0, 7);
    lastMonth = rules.nextMonth(thisMonth, -1);
    next = rules.nextMonth(thisMonth);
    lastWork = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    nextWork = rules.datesOfMonth(next).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Leave Stores', name: 'Lata Owner', mobile: '9711111111', password: 'owner-pass-1' })).status).toBe(201);
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Sunil Rao', mobile: '9722222222', monthlySalaryRupees: 20000, joiningDate: '2026-01-01' });
    staffId = add.data.id;
    expect((await call(staffJar, '/auth/login', { mobile: '9722222222', password: add.data.tempPassword })).status).toBe(200);
    expect((await call(staffJar, '/auth/password', { password: 'sunil-pass-1' })).status).toBe(200);
    const t = await call<{ types: Type[] }>(owner, '/owner/leave-types');
    types = Object.fromEntries(t.data.types.map((x) => [x.name, x]));
    expect(types.Casual).toMatchObject({ paid: true, paidDaysPerYear: 12, isDefault: true });
    expect(types.Sick).toMatchObject({ paid: true, paidDaysPerYear: 6 });
    expect(types.Unpaid).toMatchObject({ paid: false, paidDaysPerYear: 0 });
  });

  it('owner records 2 days of unpaid leave last month, and salary takes them off', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: staffId } });
    const unpaidDays = lastWork.slice(2, 4);
    // Present on every other working day last month.
    await prisma.dayMark.createMany({ data: lastWork.filter((d) => !unpaidDays.includes(d)).map((date) => ({ businessId: u.businessId, userId: staffId, date, status: 'Present', byUserId: staffId })) });
    const r = await call<{ days: number; unpaidDays: number }>(owner, '/owner/leaves', { userId: staffId, leaveTypeId: types.Unpaid.id, fromDate: unpaidDays[0], toDate: unpaidDays[1], reason: 'Village visit' });
    expect(r.status).toBe(201);
    expect(r.data).toMatchObject({ days: 2, unpaidDays: 2 });
    const row = await salaryRow(lastMonth);
    expect(row.unpaidDays).toBe(2);
    expect(row.unpaidDeductionMinor).toBe(Math.round((2_000_000 * 2) / lastWork.length));
  });

  it('recorded paid leave turns a present day into Casual leave without costing pay', async () => {
    const r = await call(owner, '/owner/leaves', { userId: staffId, leaveTypeId: types.Casual.id, fromDate: lastWork[5], toDate: lastWork[5] });
    expect(r.status).toBe(201);
    const mark = await prisma.dayMark.findUniqueOrThrow({ where: { userId_date: { userId: staffId, date: lastWork[5] } } });
    expect(mark).toMatchObject({ status: 'Leave', leaveTypeId: types.Casual.id });
    expect((await salaryRow(lastMonth)).unpaidDays).toBe(2);
    expect((await balance(lastWork[5], 'Casual')).used).toBe(1);
  });

  it('refuses leave that overlaps leave already approved', async () => {
    const r = await call(owner, '/owner/leaves', { userId: staffId, leaveTypeId: types.Sick.id, fromDate: lastWork[3], toDate: lastWork[4] });
    expect(r.status).toBe(409);
  });

  let sickId = '';
  it('staff ask for 3 days of sick leave next month; a clashing ask is refused', async () => {
    const r = await call<{ id: string; days: number; unpaidDays: number }>(staffJar, '/me/leaves', { leaveTypeId: types.Sick.id, fromDate: nextWork[3], toDate: nextWork[5], reason: 'Eye operation' });
    expect(r.status).toBe(201);
    expect(r.data.unpaidDays).toBe(0);
    sickId = r.data.id;
    expect(r.data.days).toBe(rules.leaveWorkingDays(nextWork[3], nextWork[5], 0).length);
    const clash = await call(staffJar, '/me/leaves', { leaveTypeId: types.Casual.id, fromDate: nextWork[5], toDate: nextWork[6], reason: 'Wedding' });
    expect(clash.status).toBe(409);
    // The clash comes back with a code and the raw dates, which the app shows in the person's language.
    expect(clash.data).toMatchObject({ code: 'leaveWaitingFor', vars: { dates: `${nextWork[3]} to ${nextWork[5]}` } });
    const mine = await call<{ balances: Bal[]; leaves: { id: string; status: string }[] }>(staffJar, '/me/leaves');
    expect(mine.data.leaves.find((l) => l.id === sickId)?.status).toBe('Requested');
  });

  it('staff can’t ask for leave far in the past, across the year end, or only on a weekly off', async () => {
    const old = rules.addDays(rules.todayIst(), -20);
    expect((await call(staffJar, '/me/leaves', { leaveTypeId: types.Casual.id, fromDate: old, toDate: old, reason: 'Fever' })).status).toBe(400);
    const y = Number(rules.todayIst().slice(0, 4)) + 1;
    expect((await call(staffJar, '/me/leaves', { leaveTypeId: types.Casual.id, fromDate: `${y}-12-30`, toDate: `${y + 1}-01-02`, reason: 'Trip' })).status).toBe(400);
    const sunday = rules.datesOfMonth(next).find((d) => rules.weekday(d) === 0)!;
    const r = await call<{ error: string }>(staffJar, '/me/leaves', { leaveTypeId: types.Casual.id, fromDate: sunday, toDate: sunday, reason: 'Rest' });
    expect(r.status).toBe(400);
    expect(r.data.error).toMatch(/weekly off/);
  });

  it('staff can’t use owner routes, and another business can’t see or answer the request', async () => {
    expect((await call(staffJar, '/owner/leaves')).status).toBe(403);
    expect((await call(staffJar, `/owner/leaves/${sickId}/decide`, { approve: true })).status).toBe(403);
    const other: Jar = { cookie: '' };
    await call(other, '/auth/signup', { businessName: 'Other Leave Shop', name: 'Other Owner', mobile: '9733333333', password: 'other-pass-1' });
    expect((await call<{ requests: unknown[] }>(other, '/owner/leaves')).data.requests).toHaveLength(0);
    expect((await call(other, `/owner/leaves/${sickId}/decide`, { approve: true })).status).toBe(404);
    expect((await call(other, `/owner/leaves/balances/${staffId}`)).status).toBe(404);
  });

  it('owner sees the request, approves it, and the days become Sick leave marks', async () => {
    const list = await call<{ requests: { id: string; name: string }[] }>(owner, '/owner/leaves');
    expect(list.data.requests.map((r) => r.id)).toContain(sickId);
    const r = await call<{ days: number }>(owner, `/owner/leaves/${sickId}/decide`, { approve: true, note: 'Get well soon' });
    expect(r.status).toBe(200);
    const marks = await prisma.dayMark.findMany({ where: { leaveRequestId: sickId } });
    expect(marks).toHaveLength(r.data.days);
    expect(marks.every((m) => m.status === 'Leave' && m.leaveTypeId === types.Sick.id)).toBe(true);
    expect((await call(owner, `/owner/leaves/${sickId}/decide`, { approve: true })).status).toBe(409);
    expect((await balance(nextWork[3], 'Sick')).used).toBe(r.data.days);
    expect((await salaryRow(next)).unpaidDays).toBe(0);
  });

  let festId = '';
  it('a new 2-day paid type: asking for 3 days warns that 1 is unpaid, and salary agrees once approved', async () => {
    const t = await call<{ id: string }>(owner, '/owner/leave-types', { name: 'Festival', paid: true, paidDaysPerYear: 2 });
    expect(t.status).toBe(201);
    expect((await call(owner, '/owner/leave-types', { name: 'festival', paid: true, paidDaysPerYear: 1 })).status).toBe(409);
    const days = nextWork.slice(10, 13);
    const r = await call<{ id: string; days: number; unpaidDays: number }>(staffJar, '/me/leaves', { leaveTypeId: t.data.id, fromDate: days[0], toDate: days[2], reason: 'Pongal at home' });
    expect(r.status).toBe(201);
    festId = r.data.id;
    expect(r.data.unpaidDays).toBe(r.data.days - 2);
    expect((await call(owner, `/owner/leaves/${festId}/decide`, { approve: true })).status).toBe(200);
    expect((await salaryRow(next)).unpaidDays).toBe(r.data.days - 2);
  });

  it('staff take back approved leave that hasn’t started: marks go, salary is whole again', async () => {
    expect((await call(staffJar, `/me/leaves/${festId}/cancel`, {})).status).toBe(200);
    expect(await prisma.dayMark.count({ where: { leaveRequestId: festId } })).toBe(0);
    expect((await salaryRow(next)).unpaidDays).toBe(0);
    expect((await call(staffJar, `/me/leaves/${festId}/cancel`, {})).status).toBe(409);
  });

  it('owner turns down a request with a note; staff see it', async () => {
    const r = await call<{ id: string }>(staffJar, '/me/leaves', { leaveTypeId: types.Casual.id, fromDate: nextWork[15], toDate: nextWork[15], reason: 'Cousin’s function' });
    expect((await call(owner, `/owner/leaves/${r.data.id}/decide`, { approve: false, note: 'Stock-taking that day' })).status).toBe(200);
    const mine = await call<{ leaves: { id: string; status: string; decisionNote: string }[] }>(staffJar, '/me/leaves');
    expect(mine.data.leaves.find((l) => l.id === r.data.id)).toMatchObject({ status: 'Rejected', decisionNote: 'Stock-taking that day' });
    expect(await prisma.dayMark.count({ where: { userId: staffId, date: nextWork[15] } })).toBe(0);
  });

  it('once last month’s payslip is saved, its leave can’t be added or cancelled', async () => {
    expect((await call(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] })).status).toBe(200);
    const add = await call<{ error: string }>(owner, '/owner/leaves', { userId: staffId, leaveTypeId: types.Casual.id, fromDate: lastWork[8], toDate: lastWork[8] });
    expect(add.status).toBe(409);
    // The owner hears it by the person's name…
    expect(add.data.error).toMatch(/^.+’s payslip for \d{4}-\d{2} is already saved, so leave in that month can’t change\.$/);
    const unpaid = await prisma.leaveRequest.findFirstOrThrow({ where: { userId: staffId, fromDate: lastWork[2] } });
    const cancel = await call<{ error: string }>(owner, `/owner/leaves/${unpaid.id}/cancel`, {});
    expect(cancel.status).toBe(409);
    expect(cancel.data.error).toMatch(/’s payslip for .* so this leave can’t be cancelled\.$/);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { userId: staffId, month: lastMonth } });
    expect(slip.unpaidDays).toBe(2);
  });

  it('the person themself hears “Your payslip…”, not their own name', async () => {
    const { checkLeave, cancelLeave, LeaveError } = await import('../src/lib/leaves.js');
    const me = await prisma.user.findUniqueOrThrow({ where: { id: staffId } });
    const b = await prisma.business.findUniqueOrThrow({ where: { id: me.businessId } });
    const own = await checkLeave(b, me, types.Casual.id, lastWork[8], lastWork[8], undefined, false, true).catch((e) => e);
    expect(own).toBeInstanceOf(LeaveError);
    expect(own.message).toBe(`Your payslip for ${lastMonth} is already saved, so leave in that month can’t change.`);
    const unpaid = await prisma.leaveRequest.findFirstOrThrow({ where: { userId: staffId, fromDate: lastWork[2] }, include: { user: true } });
    const ownCancel = await cancelLeave(unpaid, staffId).catch((e) => e);
    expect(ownCancel.message).toBe(`Your payslip for ${lastMonth} is already saved, so this leave can’t be cancelled.`);
    // Through the staff route: a sick day up to a week back that falls in the saved month comes back coded, in “your” words.
    const weekBack = rules.addDays(rules.todayIst(), -7);
    const day = lastWork.filter((d) => d >= weekBack).at(-1);
    if (day) {
      const r = await call<{ error: string; code: string; vars: { month: string } }>(staffJar, '/me/leaves', { leaveTypeId: types.Sick.id, fromDate: day, toDate: day, reason: 'Fever' });
      expect(r.status).toBe(409);
      expect(r.data.code).toBe('ownLeaveMonthSaved');
      expect(r.data.vars).toEqual({ month: lastMonth });
    }
  });

  it('the default type keeps the old yearly-leave setting in step and can’t be switched off', async () => {
    expect((await call(owner, '/owner/business', { paidLeavePerYear: 10 }, 'PATCH')).status).toBe(200);
    const t = await call<{ types: Type[] }>(owner, '/owner/leave-types');
    expect(t.data.types.find((x) => x.isDefault)?.paidDaysPerYear).toBe(10);
    expect((await call(owner, `/owner/leave-types/${types.Casual.id}`, { active: false }, 'PATCH')).status).toBe(409);
    expect((await call(owner, `/owner/leave-types/${types.Sick.id}`, { paidDaysPerYear: 8 }, 'PATCH')).status).toBe(200);
  });

  it('the Excel export has a Leave sheet', async () => {
    const res = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    expect(res.status).toBe(200);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Leave')!;
    expect(ws.rowCount).toBeGreaterThanOrEqual(6);
  });

  it('the demo shop seeds (on this throwaway database) with leave to show on every screen', async () => {
    await import('../scripts/demo.ts');
    const b = await prisma.business.findFirstOrThrow({ where: { name: 'Demo Textiles (demo)' } });
    const leaves = await prisma.leaveRequest.findMany({ where: { businessId: b.id }, include: { leaveType: true } });
    expect(leaves.filter((l) => l.status === 'Approved').map((l) => l.leaveType.name).sort()).toEqual(['Casual', 'Casual', 'Unpaid']);
    // Half days: Meena's half-day Casual leave writes one half Leave mark; Arjun has a Half day mark.
    const half = leaves.find((l) => l.halfDay)!;
    expect(half).toMatchObject({ days: 1, status: 'Approved' });
    expect(await prisma.dayMark.findMany({ where: { leaveRequestId: half.id }, select: { status: true, half: true } })).toEqual([{ status: 'Leave', half: true }]);
    expect(await prisma.dayMark.count({ where: { businessId: b.id, status: 'HalfDay' } })).toBe(1);
    expect(leaves.filter((l) => l.status === 'Requested')).toHaveLength(1);
    const unpaid = leaves.find((l) => l.leaveType.name === 'Unpaid')!;
    expect(await prisma.dayMark.count({ where: { leaveRequestId: unpaid.id, status: 'Leave' } })).toBe(1);
    // Expense claims: one going with last month's salary, two waiting, one paid in cash, one turned down; the bill photo is a real PNG.
    const claims = await prisma.expenseClaim.findMany({ where: { businessId: b.id } });
    // (Plus Imran's auto fare, paid back on the saved payslip of the month before last.)
    expect(claims.map((c) => c.status).sort()).toEqual(['Approved', 'Paid', 'Paid', 'Rejected', 'Requested', 'Requested']);
    const { parsePhoto } = await import('../src/lib/claims.js');
    const withPhoto = claims.find((c) => c.photo)!;
    expect(parsePhoto(`data:image/png;base64,${Buffer.from(withPhoto.photo!).toString('base64')}`)).toMatchObject({ type: 'image/png' });
    const { salaries } = await import('../src/lib/service.js');
    const prevMonth = claims.find((c) => c.status === 'Approved')!.payMonth!;
    const prevRows = await salaries(b, prevMonth);
    expect(prevRows.find((r) => r.name === 'Kiran Desai')!.reimbursementMinor).toBe(45_000);
    // Arjun's half day shows as half a day on the salary row (whatever else the random demo days gave him).
    expect(prevRows.find((r) => r.name === 'Arjun Gowda')!.unpaidDays % 1).toBe(0.5);
    // Overtime: paid at 1.5×. Kiran's Sunday is 4 hours of it at least; Faisal stays late; Sunita leaves on time.
    const kiran = prevRows.find((r) => r.name === 'Kiran Desai')!;
    expect(kiran.overtimeMinutes).toBeGreaterThanOrEqual(240);
    expect(kiran.overtimeMinor).toBeGreaterThan(0);
    expect(prevRows.find((r) => r.name === 'Faisal Khan')!.overtimeMinutes).toBeGreaterThan(0);
    expect(prevRows.find((r) => r.name === 'Sunita Rao')!.overtimeMinutes).toBe(0);
    // Shifts: Imran is on the Evening shift (12:00, 9h). His 11:45–21:05 days are on time with no overtime; only his
    // 12:35 day is late (on the main 09:30 shift every one of his days would be late).
    const imran = await prisma.user.findFirstOrThrow({ where: { businessId: b.id, name: 'Imran Shaikh' }, include: { shift: true } });
    expect(imran.shift).toMatchObject({ name: 'Evening', start: '12:00', minutes: 540 });
    const imranDays = (await (await import('../src/lib/service.js')).monthDays(b, [imran], prevMonth)).get(imran.id)!;
    const imranIns = await prisma.punch.findMany({ where: { userId: imran.id, kind: 'In', date: { startsWith: prevMonth } } });
    expect(imranIns.length).toBeGreaterThan(10);
    for (const p of imranIns) expect(imranDays.find((d) => d.date === p.date)!.status).toBe(p.time > '12:10' ? 'Late' : 'Present');
    expect(imranIns.some((p) => p.time <= '12:10')).toBe(true);
    expect(prevRows.find((r) => r.name === 'Imran Shaikh')!.overtimeMinutes).toBe(0);
    // PF and ESI are on: Priya (₹26,000) pays PF at the ₹1,800 cap (unless unpaid days took her under ₹15,000) and no
    // ESI; Kiran is left out of PF but pays ESI; Sunita (₹18,000) pays both.
    expect(b).toMatchObject({ pfEnabled: true, esiEnabled: true });
    const priya = prevRows.find((r) => r.name === 'Priya Nair')!;
    expect(priya.pfMinor).toBeGreaterThan(0);
    expect(priya.pfMinor).toBeLessThanOrEqual(180_000);
    expect(priya.esiMinor).toBe(0);
    expect(kiran.pfMinor).toBe(0);
    expect(kiran.esiMinor).toBeGreaterThan(0);
    const sunita = prevRows.find((r) => r.name === 'Sunita Rao')!;
    expect(sunita.pfMinor).toBeGreaterThan(0);
    expect(sunita.esiMinor).toBeGreaterThan(0);
    expect(sunita.esiEmployerMinor).toBeGreaterThan(sunita.esiMinor);
    // Allowances: Kiran's travel (₹1,500) and Sunita's food (₹800), each paid in proportion to paid days; nobody else has any.
    expect(kiran.allowanceLines.map((a) => a.name)).toEqual(['Travel']);
    expect(kiran.allowanceMinor).toBeGreaterThan(0);
    expect(kiran.allowanceMinor).toBeLessThanOrEqual(150_000);
    expect(sunita.allowanceLines.map((a) => a.name)).toEqual(['Food']);
    expect(sunita.allowanceMinor).toBeLessThanOrEqual(80_000);
    expect(prevRows.filter((r) => r.allowanceMinor > 0).map((r) => r.name).sort()).toEqual(['Kiran Desai', 'Sunita Rao']);
    // Pay types: Lakshmi by the day (₹650 × paid days, exactly), Rohan by the hour (his punches, lunch left out).
    const lakshmi = prevRows.find((r) => r.name === 'Lakshmi Devi')!;
    expect(lakshmi).toMatchObject({ payType: 'Daily', payRateMinor: 65_000 });
    expect(lakshmi.grossMinor - lakshmi.unpaidDeductionMinor).toBe(65_000 * lakshmi.paidDays);
    const rohan = prevRows.find((r) => r.name === 'Rohan Shetty')!;
    expect(rohan).toMatchObject({ payType: 'Hourly', payRateMinor: 11_000, unpaidDays: 0, unpaidDeductionMinor: 0 });
    // About 8½ hours a day for 20-odd days; never the full In-to-Out (lunch is taken off).
    expect(rohan.workedMinutes).toBeGreaterThan(15 * 8 * 60);
    expect(rohan.grossMinor + rohan.overtimeMinor).toBeGreaterThan(0);
    expect(rohan.grossMinor).toBe(Math.round((11_000 * (rohan.workedMinutes - rohan.overtimeMinutes)) / 60));
    // Billing: one Roll Call invoice for last month (13 staff tracked: the 12 here and Anita up to her last day, ₹49
    // each), waiting to be marked as paid.
    const invoices = await prisma.invoice.findMany({ where: { businessId: b.id } });
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ month: prevMonth, staffCount: 13, totalMinor: 63_700, status: 'Due', buyerName: 'Demo Textiles (demo)' });
    // Holidays: one last month (nobody punched, so the grid shows it as a holiday for everyone), one coming up.
    const holidays = await prisma.holiday.findMany({ where: { businessId: b.id }, orderBy: { date: 'asc' } });
    expect(holidays).toHaveLength(2);
    expect(holidays[0].date.slice(0, 7)).toBe(prevMonth);
    expect(holidays[1].date > rules.todayIst()).toBe(true);
    // (Everyone who had joined by then: Suresh joined on the 10th, after it. Anita, who left on the 20th, was still here.)
    const staff = await prisma.user.findMany({ where: { businessId: b.id, role: 'Staff', joiningDate: { lte: holidays[0].date } } });
    expect(staff).toHaveLength(12);
    const grid = await (await import('../src/lib/service.js')).monthDays(b, staff, prevMonth);
    expect([...grid.values()].every((days) => days.find((d) => d.date === holidays[0].date)!.status === 'Holiday')).toBe(true);
    // Punch corrections: Ravi's Out on one day last month was added by the owner, with a reason, and it is in the log.
    const fixed = await prisma.punch.findMany({ where: { businessId: b.id, editedByUserId: { not: null } }, include: { user: true } });
    expect(fixed).toHaveLength(1);
    expect(fixed[0]).toMatchObject({ kind: 'Out', time: '18:30', originalTime: null, distanceMeters: null, user: { name: 'Ravi Kumar' } });
    expect(fixed[0].date.slice(0, 7)).toBe(prevMonth);
    expect(await prisma.auditEvent.count({ where: { businessId: b.id, action: 'punch.fix' } })).toBe(1);
  }, 60_000);
});
