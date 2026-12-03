// End-to-end API test for advances and loans, against a throwaway Postgres made just for this run
// (its own temp folder and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Test Postgres ports live at 453x0-453x8, below the OS ephemeral range (49152+) that app.listen(0) draws from,
// and away from the dev database on :54341. Each API suite has its own block of ten.
const PORT = 45390 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-test-'));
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

describe('advances, end to end', () => {
  const owner: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  let staffId = '';
  let thisMonth = '';
  let lastMonth = '';

  it('owner signs up and adds a salaried staff member who was present all last month', async () => {
    thisMonth = rules.todayIst().slice(0, 7);
    lastMonth = rules.nextMonth(thisMonth, -1);
    expect((await call(owner, '/auth/signup', { businessName: 'Test Stores', name: 'Asha Owner', mobile: '9811111111', password: 'owner-pass-1' })).status).toBe(201);
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Ravi Kumar', mobile: '9822222222', monthlySalaryRupees: 15000, joiningDate: '2026-01-01' });
    expect(add.status).toBe(201);
    staffId = add.data.id;
    const b = await prisma.user.findUniqueOrThrow({ where: { id: staffId } });
    // Present every working day last month, so last month's pay is the full salary.
    await prisma.dayMark.createMany({ data: rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0).map((date) => ({ businessId: b.businessId, userId: staffId, date, status: 'Present', byUserId: staffId })) });
    expect((await call(staffJar, '/auth/login', { mobile: '9822222222', password: add.data.tempPassword })).status).toBe(200);
    expect((await call(staffJar, '/auth/password', { password: 'ravi-pass-1' })).status).toBe(200);
  });

  it('rejects a monthly repayment larger than the advance', async () => {
    const r = await call(owner, '/owner/advances', { userId: staffId, amountRupees: 1000, monthlyRupees: 2000, startMonth: lastMonth });
    expect(r.status).toBe(400);
  });

  it('owner gives Rs 5,000 at Rs 2,000 a month from last month, and it shows on last month’s salary', async () => {
    expect((await call(owner, '/owner/advances', { userId: staffId, amountRupees: 5000, monthlyRupees: 2000, startMonth: lastMonth, reason: 'Medical' })).status).toBe(201);
    const s = await call<{ rows: { userId: string; netMinor: number; advanceDeductionMinor: number; grossMinor: number; professionalTaxMinor: number; unpaidDeductionMinor: number }[] }>(owner, `/owner/salaries?month=${lastMonth}`);
    const row = s.data.rows.find((r) => r.userId === staffId)!;
    expect(row.advanceDeductionMinor).toBe(200_000);
    expect(row.netMinor).toBe(row.grossMinor - row.unpaidDeductionMinor - row.professionalTaxMinor - 200_000);
    expect(row.netMinor).toBe(1_500_000 - 200_000);
  });

  it('saving the payslip records the repayment; balance drops to Rs 3,000 for both owner and staff', async () => {
    const rel = await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] });
    expect(rel.data.released).toBe(1);
    const slip = await prisma.payslip.findUniqueOrThrow({ where: { userId_month: { userId: staffId, month: lastMonth } } });
    expect(slip.advanceDeductionMinor).toBe(200_000);
    const o = await call<{ active: { balanceMinor: number; repaidMinor: number; schedule: { month: string; amountMinor: number }[] }[]; outstandingMinor: number }>(owner, '/owner/advances');
    expect(o.data.outstandingMinor).toBe(300_000);
    expect(o.data.active[0].schedule).toEqual([{ month: thisMonth, amountMinor: 200_000 }, { month: rules.nextMonth(thisMonth), amountMinor: 100_000 }]);
    const m = await call<{ owedMinor: number }>(staffJar, '/me/advances');
    expect(m.data.owedMinor).toBe(300_000);
    // Saving again changes nothing: no double repayment.
    expect((await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [staffId] })).data.released).toBe(0);
    expect(await prisma.advanceRepayment.count()).toBe(1);
  });

  it('a released month stays fixed, and a new advance cannot start in it', async () => {
    const s = await call<{ rows: { userId: string; advanceDeductionMinor: number; released: boolean }[] }>(owner, `/owner/salaries?month=${lastMonth}`);
    expect(s.data.rows[0]).toMatchObject({ released: true, advanceDeductionMinor: 200_000 });
    const r = await call<{ error: string }>(owner, '/owner/advances', { userId: staffId, amountRupees: 1000, monthlyRupees: 500, startMonth: lastMonth });
    expect(r.status).toBe(409);
    expect(r.data.error).toContain(thisMonth);
  });

  it('staff ask for an advance; only one request can wait at a time; staff cannot use owner routes', async () => {
    expect((await call(staffJar, '/me/advances', { amountRupees: 3000, monthlyRupees: 1000, reason: 'School fees' })).status).toBe(201);
    expect((await call(staffJar, '/me/advances', { amountRupees: 1000, monthlyRupees: 500, reason: 'Again' })).status).toBe(409);
    expect((await call(staffJar, '/owner/advances')).status).toBe(403);
    expect((await call<{ pending: boolean }>(staffJar, '/me/advances')).data.pending).toBe(true);
  });

  it('another business cannot see or answer the request', async () => {
    const other: Jar = { cookie: '' };
    await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Other Owner', mobile: '9833333333', password: 'other-pass-1' });
    expect((await call<{ requests: unknown[] }>(other, '/owner/advances')).data.requests).toHaveLength(0);
    const req = await prisma.advance.findFirstOrThrow({ where: { status: 'Requested' } });
    expect((await call(other, `/owner/advances/${req.id}/decide`, { approve: true })).status).toBe(404);
  });

  it('owner approves with a start month already saved: it moves to the first open month', async () => {
    const o = await call<{ requests: { id: string }[] }>(owner, '/owner/advances');
    const id = o.data.requests[0].id;
    expect((await call(owner, `/owner/advances/${id}/decide`, { approve: true, monthlyRupees: 1500, startMonth: lastMonth })).status).toBe(200);
    const a = await prisma.advance.findUniqueOrThrow({ where: { id } });
    expect(a).toMatchObject({ status: 'Active', startMonth: thisMonth, monthlyRepayMinor: 150_000 });
    expect((await call(owner, `/owner/advances/${id}/decide`, { approve: false })).status).toBe(409);
    const m = await call<{ owedMinor: number }>(staffJar, '/me/advances');
    expect(m.data.owedMinor).toBe(300_000 + 300_000);
  });

  it('this month’s salary takes both advances, oldest first', async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: staffId } });
    await prisma.dayMark.createMany({ data: rules.datesOfMonth(thisMonth).filter((d) => rules.weekday(d) !== 0).map((date) => ({ businessId: u.businessId, userId: staffId, date, status: 'Present', byUserId: staffId })) });
    const s = await call<{ rows: { userId: string; advanceDeductionMinor: number; netMinor: number }[] }>(owner, `/owner/salaries?month=${thisMonth}`);
    const row = s.data.rows.find((r) => r.userId === staffId)!;
    expect(row.advanceDeductionMinor).toBe(200_000 + 150_000);
    expect(row.netMinor).toBe(1_500_000 - 350_000);
  });

  it('a turned-down request shows as not given and owes nothing', async () => {
    await call(staffJar, '/me/advances', { amountRupees: 500, monthlyRupees: 500, reason: 'Festival' });
    const req = await prisma.advance.findFirstOrThrow({ where: { status: 'Requested' } });
    expect((await call(owner, `/owner/advances/${req.id}/decide`, { approve: false, note: 'Next month' })).status).toBe(200);
    const m = await call<{ advances: { id: string; status: string; balanceMinor: number }[]; owedMinor: number }>(staffJar, '/me/advances');
    expect(m.data.advances.find((a) => a.id === req.id)).toMatchObject({ status: 'Rejected', balanceMinor: 0 });
    expect(m.data.owedMinor).toBe(600_000);
  });

  it('an advance repaid in full closes itself when the payslip is saved', async () => {
    const add = await call<{ id: string }>(owner, '/owner/staff', { name: 'Meena Pillai', mobile: '9844444444', monthlySalaryRupees: 12000, joiningDate: '2026-01-01' });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: add.data.id } });
    await prisma.dayMark.createMany({ data: rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0).map((date) => ({ businessId: u.businessId, userId: u.id, date, status: 'Present', byUserId: u.id })) });
    expect((await call(owner, '/owner/advances', { userId: u.id, amountRupees: 1000, monthlyRupees: 1000, startMonth: lastMonth })).status).toBe(201);
    expect((await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [u.id] })).data.released).toBe(1);
    const a = await prisma.advance.findFirstOrThrow({ where: { userId: u.id } });
    expect(a.status).toBe('Repaid');
    const o = await call<{ closed: { id: string; balanceMinor: number }[] }>(owner, '/owner/advances');
    expect(o.data.closed.find((x) => x.id === a.id)).toMatchObject({ balanceMinor: 0 });
  });

  it('the Excel export includes the advances sheets', async () => {
    const res = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    expect(res.status).toBe(200);
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
    expect(wb.getWorksheet('Advances')!.rowCount).toBe(5); // header + 4 advances
    expect(wb.getWorksheet('Advance repayments')!.rowCount).toBe(3);
  });
});
