// End-to-end API test for staff expense claims, against a throwaway Postgres made just for this run
// (its own temp folder and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A different port range from the advances (5439x) and leaves (5438x) tests, since test files run side by side.
const PORT = 54370 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-claims-test-'));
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
const raw = (jar: Jar, path: string) => fetch(`${base}/api${path}`, { headers: { cookie: jar.cookie } });

// A JPEG-looking photo of about 300 KB: bigger than the normal 50 KB request limit, well under the photo limit.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]), Buffer.alloc(300_000, 7)]);
const photo = `data:image/jpeg;base64,${JPEG.toString('base64')}`;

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

type Claim = { id: string; status: string; amountMinor: number; payMonth: string | null; paidInCash: boolean; hasPhoto: boolean; decisionNote: string | null; name?: string };
type SalaryRow = { userId: string; netMinor: number; reimbursementMinor: number; grossMinor: number; released: boolean };

describe('expense claims, end to end', () => {
  const owner: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  let staffId = '';
  let today = '';
  let thisMonth = '';
  let lastMonth = '';
  let firstId = '';
  const ask = (body: Record<string, unknown>) => call<{ id: string; error?: string }>(staffJar, '/me/claims', { spentOn: today, category: 'Fuel', amountRupees: 450, note: 'Petrol for delivery bike', ...body });
  const salaryRow = async (month: string) => (await call<{ rows: SalaryRow[] }>(owner, `/owner/salaries?month=${month}`)).data.rows.find((r) => r.userId === staffId)!;

  it('owner signs up and adds a salaried staff member who was present all last month', async () => {
    today = rules.todayIst();
    thisMonth = today.slice(0, 7);
    lastMonth = rules.nextMonth(thisMonth, -1);
    expect((await call(owner, '/auth/signup', { businessName: 'Claim Stores', name: 'Asha Owner', mobile: '9811111111', password: 'owner-pass-1' })).status).toBe(201);
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Kiran Desai', mobile: '9822222222', monthlySalaryRupees: 15000, joiningDate: '2026-01-01' });
    staffId = add.data.id;
    const u = await prisma.user.findUniqueOrThrow({ where: { id: staffId } });
    await prisma.dayMark.createMany({ data: rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0).map((date) => ({ businessId: u.businessId, userId: staffId, date, status: 'Present', byUserId: staffId })) });
    expect((await call(staffJar, '/auth/login', { mobile: '9822222222', password: add.data.tempPassword })).status).toBe(200);
    expect((await call(staffJar, '/auth/password', { password: 'kiran-pass-1' })).status).toBe(200);
    await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Other Owner', mobile: '9833333333', password: 'other-pass-1' });
  });

  it('refuses a future bill, an old bill, a missing note and a photo that is not an image', async () => {
    expect((await ask({ spentOn: rules.addDays(today, 1) })).status).toBe(400);
    expect((await ask({ spentOn: rules.addDays(today, -91) })).data.error).toMatch(/90 days/);
    expect((await ask({ note: '' })).status).toBe(400);
    expect((await ask({ category: 'Holiday' })).status).toBe(400);
    const svg = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString('base64')}`;
    expect((await ask({ photo: svg })).data.error).toMatch(/JPEG/);
    expect(await prisma.expenseClaim.count()).toBe(0);
  });

  it('every route refuses a date or month that is not on the calendar, with a 400 and nothing saved', async () => {
    const casual = (await call<{ types: { id: string; name: string }[] }>(staffJar, '/me/leaves')).data.types.find((t) => t.name === 'Casual')!;
    const before = await Promise.all([prisma.expenseClaim.count(), prisma.leaveRequest.count(), prisma.dayMark.count(), prisma.advance.count(), prisma.user.count(), prisma.payslip.count()]);
    const bad: [Jar, string, Record<string, unknown>][] = [
      [staffJar, '/me/claims', { spentOn: `${thisMonth}-32`, category: 'Fuel', amountRupees: 450, note: 'Petrol for delivery bike' }],
      [staffJar, '/me/claims', { spentOn: '2026-02-30', category: 'Fuel', amountRupees: 450, note: 'Petrol for delivery bike' }],
      [staffJar, '/me/leaves', { leaveTypeId: casual.id, fromDate: '2026-11-31', toDate: '2026-12-01', reason: 'Family function' }],
      [owner, '/owner/leaves', { userId: staffId, leaveTypeId: casual.id, fromDate: '2026-13-01', toDate: '2026-13-02' }],
      [owner, '/owner/marks', { userId: staffId, date: '2026-02-30', status: 'Present' }],
      [owner, '/owner/staff', { name: 'Bad Date', mobile: '9844444444', monthlySalaryRupees: 9000, joiningDate: '2026-04-31' }],
      [owner, '/owner/advances', { userId: staffId, amountRupees: 3000, monthlyRupees: 1000, startMonth: '2026-13' }],
      [owner, '/owner/salaries/release', { month: '2026-13', userIds: [staffId] }],
    ];
    for (const [jar, path, body] of bad) expect((await call(jar, path, body)).status, `${path} ${JSON.stringify(body)}`).toBe(400);
    expect(await Promise.all([prisma.expenseClaim.count(), prisma.leaveRequest.count(), prisma.dayMark.count(), prisma.advance.count(), prisma.user.count(), prisma.payslip.count()])).toEqual(before);
    // A month in the query string that isn't real falls back to this month instead of working out pay for "2026-13".
    expect((await call<{ month: string }>(owner, '/owner/salaries?month=2026-13')).data.month).toBe(thisMonth);
  });

  it('staff send a claim with a 300 KB bill photo, and one without a photo', async () => {
    const r = await ask({ photo });
    expect(r.status).toBe(201);
    firstId = r.data.id;
    expect((await ask({ category: 'Travel', amountRupees: 120, note: 'Auto to the bank' })).status).toBe(201);
    const mine = await call<{ claims: Claim[]; waitingMinor: number; categories: string[] }>(staffJar, '/me/claims');
    expect(mine.data.claims).toHaveLength(2);
    expect(mine.data.waitingMinor).toBe(45_000 + 12_000);
    expect(mine.data.claims.find((c) => c.id === firstId)).toMatchObject({ status: 'Requested', hasPhoto: true });
    expect(mine.data.categories).toContain('Supplies');
  });

  it('the bill photo comes back as the same image, to the staff member and their owner only', async () => {
    for (const [jar, path] of [[staffJar, `/me/claims/${firstId}/photo`], [owner, `/owner/claims/${firstId}/photo`]] as const) {
      const res = await raw(jar, path);
      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toBe('image/jpeg');
      expect(res.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await res.arrayBuffer()).equals(JPEG)).toBe(true);
    }
    expect((await raw(other, `/owner/claims/${firstId}/photo`)).status).toBe(404);
    expect((await raw(staffJar, `/owner/claims/${firstId}/photo`)).status).toBe(403);
  });

  it('staff cannot use owner routes; another business sees nothing and cannot answer', async () => {
    expect((await call(staffJar, '/owner/claims')).status).toBe(403);
    expect((await call<{ requests: Claim[] }>(other, '/owner/claims')).data.requests).toHaveLength(0);
    expect((await call(other, `/owner/claims/${firstId}/decide`, { approve: true })).status).toBe(404);
  });

  it('owner approves: it is added to last month’s salary (not yet saved), on top of take-home', async () => {
    const o = await call<{ requests: Claim[]; waitingMinor: number }>(owner, '/owner/claims');
    expect(o.data.requests.map((c) => c.name)).toEqual(['Kiran Desai', 'Kiran Desai']);
    expect(o.data.waitingMinor).toBe(57_000);
    expect((await call(owner, `/owner/claims/${firstId}/decide`, { approve: true })).status).toBe(200);
    expect((await call(owner, `/owner/claims/${firstId}/decide`, { approve: false })).status).toBe(409);
    expect(await prisma.expenseClaim.findUniqueOrThrow({ where: { id: firstId } })).toMatchObject({ status: 'Approved', payMonth: lastMonth });
    const row = await salaryRow(lastMonth);
    expect(row.reimbursementMinor).toBe(45_000);
    expect(row.netMinor).toBe(1_500_000 + 45_000);
    expect((await salaryRow(thisMonth)).reimbursementMinor).toBe(0); // not counted twice
    const mine = await call<{ comingMinor: number }>(staffJar, '/me/claims');
    expect(mine.data.comingMinor).toBe(45_000);
  });

  it('staff take back a claim still waiting, but not one already answered', async () => {
    const auto = await prisma.expenseClaim.findFirstOrThrow({ where: { category: 'Travel' } });
    expect((await call(staffJar, `/me/claims/${auto.id}/withdraw`, {})).status).toBe(200);
    expect((await call(staffJar, `/me/claims/${auto.id}/withdraw`, {})).status).toBe(409);
    expect((await call(staffJar, `/me/claims/${firstId}/withdraw`, {})).status).toBe(409);
    expect((await call<{ claims: Claim[] }>(staffJar, '/me/claims')).data.claims.map((c) => c.id)).toEqual([firstId]);
  });

  it('owner marks a claim paid in cash (it stays off the salary) and turns one down with a note', async () => {
    const cash = await ask({ category: 'Supplies', amountRupees: 1280, note: 'Thread and buttons' });
    expect((await call(owner, `/owner/claims/${cash.data.id}/decide`, { approve: true, paidInCash: true })).status).toBe(200);
    const no = await ask({ category: 'Food', amountRupees: 600, note: 'Lunch' });
    expect((await call(owner, `/owner/claims/${no.data.id}/decide`, { approve: false, note: 'Lunch is not covered' })).status).toBe(200);
    const mine = (await call<{ claims: Claim[] }>(staffJar, '/me/claims')).data.claims;
    expect(mine.find((c) => c.id === cash.data.id)).toMatchObject({ status: 'Paid', paidInCash: true, payMonth: null });
    expect(mine.find((c) => c.id === no.data.id)).toMatchObject({ status: 'Rejected', decisionNote: 'Lunch is not covered' });
    expect((await salaryRow(lastMonth)).reimbursementMinor).toBe(45_000);
  });

  it('saving the payslip pays the claim: it is fixed on the payslip, PDF and Excel, and cannot be paid twice', async () => {
    expect((await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] })).data.released).toBe(1);
    const slip = await prisma.payslip.findUniqueOrThrow({ where: { userId_month: { userId: staffId, month: lastMonth } } });
    expect(slip).toMatchObject({ reimbursementMinor: 45_000, netMinor: 1_545_000 });
    expect(await prisma.expenseClaim.findUniqueOrThrow({ where: { id: firstId } })).toMatchObject({ status: 'Paid', payslipId: slip.id });
    expect(await salaryRow(lastMonth)).toMatchObject({ released: true, reimbursementMinor: 45_000, netMinor: 1_545_000 });
    expect((await call(owner, `/owner/claims/${firstId}/decide`, { approve: true, paidInCash: true })).status).toBe(409);
    const pdf = await raw(staffJar, `/me/payslips/${slip.id}.pdf`);
    expect(pdf.headers.get('content-type')).toBe('application/pdf');
    expect((await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] })).data.released).toBe(0);
  });

  it('a claim approved after last month is saved goes with this month’s salary', async () => {
    const r = await ask({ amountRupees: 300, note: 'Petrol again' });
    expect((await call(owner, `/owner/claims/${r.data.id}/decide`, { approve: true })).status).toBe(200);
    expect(await prisma.expenseClaim.findUniqueOrThrow({ where: { id: r.data.id } })).toMatchObject({ payMonth: thisMonth });
    expect((await salaryRow(thisMonth)).reimbursementMinor).toBe(30_000);
    // The owner can still switch an approved claim to cash before the salary is saved; it then leaves the salary.
    expect((await call(owner, `/owner/claims/${r.data.id}/decide`, { approve: true, paidInCash: true })).status).toBe(200);
    expect((await salaryRow(thisMonth)).reimbursementMinor).toBe(0);
  });

  it('a person with no monthly salary can only be paid in cash', async () => {
    const add = await call<{ id: string }>(owner, '/owner/staff', { name: 'Day Helper', mobile: '9844444444' });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: add.data.id } });
    const c = await prisma.expenseClaim.create({ data: { businessId: u.businessId, userId: u.id, spentOn: today, category: 'Other', amountMinor: 5_000, note: 'Water cans', status: 'Requested' } });
    expect((await call<{ error: string }>(owner, `/owner/claims/${c.id}/decide`, { approve: true })).data.error).toMatch(/cash/);
    expect((await call(owner, `/owner/claims/${c.id}/decide`, { approve: true, paidInCash: true })).status).toBe(200);
  });

  it('every step is in the audit log, and the Excel export has the claims sheet and payslip column', async () => {
    const actions = (await prisma.auditEvent.findMany({ where: { action: { startsWith: 'claim.' } } })).map((e) => e.action);
    for (const a of ['claim.request', 'claim.approve', 'claim.withdraw', 'claim.paid-cash', 'claim.reject']) expect(actions).toContain(a);
    const res = await raw(owner, '/owner/export.xlsx');
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
    const sheet = wb.getWorksheet('Expense claims')!;
    expect(sheet.rowCount).toBe(1 + 5); // header + 5 claims (the withdrawn one is left out)
    expect(wb.getWorksheet('Payslips')!.getRow(1).values).toContain('Claims paid back (Rs)');
  });
});
