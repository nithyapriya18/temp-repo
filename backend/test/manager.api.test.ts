// The manager role on the demo shop: Priya (9000000005) runs the team's day, leaves and claims,
// but never sees or changes pay, billing or settings, and never answers for herself.
// Runs on a throwaway Postgres (never the dev database).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port block (see advances.api.test.ts), since test files run side by side.
const PORT = 45460 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-manager-test-'));
const pg = new EmbeddedPostgres({ databaseDir: join(dir, 'pg'), user: 'postgres', password: 'postgres', port: PORT, persistent: false, onLog: () => {} });
const backend = fileURLToPath(new URL('..', import.meta.url));

let base = '';
let server: { close: () => void } | undefined;
let prisma: typeof import('../src/lib/db.js').prisma;
let rules: typeof import('../src/lib/rules.js');
// Loaded after DATABASE_URL is set (auth.ts pulls in the Prisma client).
let managerMay: typeof import('../src/lib/auth.js').managerMay;
let MANAGER_ROUTES: typeof import('../src/lib/auth.js').MANAGER_ROUTES;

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
async function login(mobile: string): Promise<Jar> {
  const jar = { cookie: '' };
  const r = await call(jar, '/auth/login', { mobile, password: 'demo-pass-123' });
  // Says who answered if this ever flakes again (Round 34 saw a 404 here once in three runs).
  expect(r.status, `login ${mobile} → ${r.status} ${JSON.stringify(r.data)} at ${base}`).toBe(200);
  return jar;
}

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('rollcall_manager_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_manager_test`;
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  execSync('npx prisma db push --skip-generate', { cwd: backend, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  ({ prisma } = await import('../src/lib/db.js'));
  rules = await import('../src/lib/rules.js');
  ({ managerMay, MANAGER_ROUTES } = await import('../src/lib/auth.js'));
  await import('../scripts/demo.ts');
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

const person = (name: string) => prisma.user.findFirstOrThrow({ where: { name, business: { name: 'Demo Textiles (demo)' } } });

describe('what a manager may do (rule)', () => {
  it('lists only the team part of the owner routes; pay, billing and settings stay owner-only', () => {
    for (const [m, p] of [['GET', '/today'], ['GET', '/month'], ['POST', '/marks'], ['PUT', '/punches'], ['GET', '/leaves'], ['POST', '/leaves/abc/decide'],
      ['POST', '/leaves/abc/cancel'], ['GET', '/claims'], ['GET', '/claims/abc/photo'], ['POST', '/claims/abc/decide'], ['GET', '/leaves/balances/abc']]) expect(managerMay(m, p)).toBe(true);
    for (const [m, p] of [['GET', '/salaries'], ['GET', '/salary-register.xlsx'], ['GET', '/reports'], ['GET', '/reports.xlsx'], ['POST', '/salaries/release'],
      ['GET', '/advances'], ['POST', '/advances'], ['GET', '/billing'], ['PATCH', '/business'], ['GET', '/export.xlsx'], ['POST', '/staff'], ['PATCH', '/staff/abc'],
      ['POST', '/staff/abc/reset-password'], ['GET', '/payslips/abc.pdf'], ['POST', '/holidays'], ['POST', '/shifts'], ['PATCH', '/leave-types/abc'],
      ['POST', '/leaves/abc/decide/extra'], ['GET', '/today/x'], ['DELETE', '/marks']]) expect(managerMay(m, p)).toBe(false);
    expect(MANAGER_ROUTES.length).toBeGreaterThan(0);
  });
});

describe('manager role (demo shop)', () => {
  it('Priya is the demo manager; signed in she is staff with manager on, and still has her own Punch and My pay', async () => {
    const priya = await login('9000000005');
    const me = await call(priya, '/auth/me');
    expect(me.data.user).toMatchObject({ name: 'Priya Nair', role: 'Staff', manager: true });
    expect((await call(priya, '/me/pay')).status).toBe(200);
    const ravi = await login('9000000003');
    expect((await call(ravi, '/auth/me')).data.user.manager).toBe(false);
    const owner = await login('9000000001');
    expect((await call(owner, '/auth/me')).data.user.manager).toBe(false);
  });

  it('opens the team screens, and the staff list carries no pay', async () => {
    const priya = await login('9000000005');
    for (const path of ['/owner/today', '/owner/month', '/owner/leaves', '/owner/claims', '/owner/leave-types', '/owner/holidays', '/owner/shifts']) {
      expect((await call(priya, path)).status, path).toBe(200);
    }
    const staff = await call(priya, '/owner/staff');
    expect(staff.status).toBe(200);
    expect(staff.data.people).toHaveLength(12);
    for (const p of staff.data.people) {
      for (const k of ['monthlySalaryMinor', 'payType', 'allowances', 'noPf', 'noEsi', 'mustChangePassword']) expect(p, k).not.toHaveProperty(k);
    }
    expect(staff.data).not.toHaveProperty('pfEnabled');
    expect(staff.data.people.find((p: any) => p.name === 'Priya Nair').manager).toBe(true);
    // The owner still sees pay, and who the manager is.
    const owner = await login('9000000001');
    const full = await call(owner, '/owner/staff');
    expect(full.data.people.find((p: any) => p.name === 'Ravi Kumar').monthlySalaryMinor).toBe(1_400_000);
    expect(full.data.people.find((p: any) => p.name === 'Priya Nair').manager).toBe(true);
  });

  it('is refused pay, advances, payslips, reports, billing, settings and staff changes', async () => {
    const priya = await login('9000000005');
    const ravi = await person('Ravi Kumar');
    const self = await person('Priya Nair');
    const month = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { userId: ravi.id } });
    const refused: [string, unknown?, string?][] = [
      ['/owner/salaries'], [`/owner/salary-register.xlsx?month=${month}`], ['/owner/reports'], ['/owner/reports.xlsx'], ['/owner/advances'], ['/owner/billing'], ['/owner/export.xlsx'],
      [`/owner/payslips/${slip.id}.pdf`],
      ['/owner/salaries/release', { month, userIds: [ravi.id] }], ['/owner/advances', { userId: self.id, amountRupees: 5000, monthlyRupees: 1000, startMonth: month }],
      ['/owner/business', { name: 'Taken over' }, 'PATCH'], ['/owner/staff', { name: 'New Person', mobile: '9876500000' }],
      [`/owner/staff/${self.id}`, { monthlySalaryRupees: 99000 }, 'PATCH'], [`/owner/staff/${ravi.id}`, { manager: true }, 'PATCH'],
      [`/owner/staff/${ravi.id}/reset-password`, {}], ['/owner/holidays', { date: `${month}-20`, name: 'Made up' }], ['/owner/shifts', { name: 'Night', start: '22:00', minutes: 480 }],
    ];
    for (const [path, body, method] of refused) {
      const r = await call(priya, path, body, method);
      expect(r.status, `${method ?? (body ? 'POST' : 'GET')} ${path}`).toBe(403);
      if (r.data.error) expect(r.data.error).toBe('Only the owner can do this.');
    }
    // Nothing changed behind the refusals.
    expect((await person('Priya Nair')).monthlySalaryMinor).toBe(2_600_000);
    expect((await person('Ravi Kumar')).isManager).toBe(false);
    expect(await prisma.payslip.count({ where: { month } })).toBe(0);
    expect((await prisma.business.findFirstOrThrow({ where: { name: 'Demo Textiles (demo)' } })).name).toBe('Demo Textiles (demo)');
  });

  it('marks and fixes the team’s days (saved with her name in the log), but never her own', async () => {
    const priya = await login('9000000005');
    const ravi = await person('Ravi Kumar');
    const self = await person('Priya Nair');
    const date = `${rules.nextMonth(rules.todayIst().slice(0, 7), -1)}-14`;
    const marked = await call(priya, '/owner/marks', { userId: ravi.id, date, status: 'Absent' });
    expect(marked.status).toBe(200);
    expect((await prisma.dayMark.findUniqueOrThrow({ where: { userId_date: { userId: ravi.id, date } } })).byUserId).toBe(self.id);
    expect(await prisma.auditEvent.count({ where: { byUserId: self.id, action: 'mark', detail: { contains: 'Ravi Kumar' } } })).toBe(1);
    expect((await call(priya, '/owner/marks', { userId: ravi.id, date, status: 'Clear' })).status).toBe(200);

    const own = await call(priya, '/owner/marks', { userId: self.id, date, status: 'Present' });
    expect(own.status).toBe(403);
    expect(own.data.error).toMatch(/Ask the owner/);
    const fix = await call(priya, '/owner/punches', { userId: self.id, date, times: { In: '09:00', LunchOut: null, LunchIn: null, Out: '18:00' }, reason: 'forgot to punch' }, 'PUT');
    expect(fix.status).toBe(403);
    expect(await prisma.punch.count({ where: { userId: self.id, date, editedByUserId: self.id } })).toBe(0);
    // A punch fix on someone else goes through.
    const fixRavi = await call(priya, '/owner/punches', { userId: ravi.id, date, times: { In: '09:20', LunchOut: null, LunchIn: null, Out: '18:30' }, reason: 'phone died' }, 'PUT');
    expect([200, 400]).toContain(fixRavi.status); // 400 only if nothing changed (the demo already had exactly these times)
  });

  it('answers the team’s leave and claims, but her own go to the owner', async () => {
    const priya = await login('9000000005');
    const owner = await login('9000000001');
    const self = await person('Priya Nair');
    const ravi = await person('Ravi Kumar');
    const b = await prisma.business.findFirstOrThrow({ where: { name: 'Demo Textiles (demo)' } });
    const casual = await prisma.leaveType.findFirstOrThrow({ where: { businessId: b.id, isDefault: true } });
    // A working day next month, clear of anything the demo wrote.
    const next = rules.nextMonth(rules.todayIst().slice(0, 7), 1);
    const day = [`${next}-11`, `${next}-12`, `${next}-13`].find((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== b.weeklyOff)!;
    const mk = (userId: string) => prisma.leaveRequest.create({ data: { businessId: b.id, userId, leaveTypeId: casual.id, fromDate: day, toDate: day, days: 1, halfDay: false, reason: 'family function', status: 'Requested', requestedBy: 'Staff' } });
    const theirs = await mk(ravi.id);
    const hers = await mk(self.id);

    const list = await call(priya, '/owner/leaves');
    expect(list.data.requests.map((r: any) => r.id)).toEqual(expect.arrayContaining([theirs.id, hers.id]));

    const ok = await call(priya, `/owner/leaves/${theirs.id}/decide`, { approve: true });
    expect(ok.status).toBe(200);
    expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id: theirs.id } })).decidedByUserId).toBe(self.id);
    expect((await prisma.dayMark.findUniqueOrThrow({ where: { userId_date: { userId: ravi.id, date: day } } })).status).toBe('Leave');

    const no = await call(priya, `/owner/leaves/${hers.id}/decide`, { approve: true });
    expect(no.status).toBe(403);
    expect((await prisma.leaveRequest.findUniqueOrThrow({ where: { id: hers.id } })).status).toBe('Requested');
    expect((await call(priya, '/owner/leaves', { userId: self.id, leaveTypeId: casual.id, fromDate: day, toDate: day })).status).toBe(403);
    expect((await call(owner, `/owner/leaves/${hers.id}/decide`, { approve: true })).status).toBe(200);
    expect((await call(priya, `/owner/leaves/${hers.id}/cancel`, {})).status).toBe(403);
    // She can take back the team's approved leave (before payslips are saved).
    expect((await call(priya, `/owner/leaves/${theirs.id}/cancel`, {})).status).toBe(200);

    const claimFor = (userId: string) => prisma.expenseClaim.create({ data: { businessId: b.id, userId, spentOn: rules.todayIst(), category: 'Travel', amountMinor: 15000, note: 'auto to supplier', status: 'Requested' } });
    const theirClaim = await claimFor(ravi.id);
    const herClaim = await claimFor(self.id);
    expect((await call(priya, `/owner/claims/${theirClaim.id}/decide`, { approve: true })).status).toBe(200);
    expect((await prisma.expenseClaim.findUniqueOrThrow({ where: { id: theirClaim.id } })).status).toBe('Approved');
    const mine = await call(priya, `/owner/claims/${herClaim.id}/decide`, { approve: true });
    expect(mine.status).toBe(403);
    expect((await prisma.expenseClaim.findUniqueOrThrow({ where: { id: herClaim.id } })).status).toBe('Requested');
    expect((await call(owner, `/owner/claims/${herClaim.id}/decide`, { approve: false, note: 'no bill' })).status).toBe(200);
  });

  it('only the owner makes someone a manager; it takes effect at once and is in the log', async () => {
    const owner = await login('9000000001');
    const ravi = await login('9000000003');
    const r = await person('Ravi Kumar');
    expect((await call(ravi, '/owner/today')).status).toBe(403);
    expect((await call(owner, `/owner/staff/${r.id}`, { manager: true }, 'PATCH')).status).toBe(200);
    expect((await call(ravi, '/owner/today')).status).toBe(200);
    expect((await call(ravi, '/auth/me')).data.user.manager).toBe(true);
    expect(await prisma.auditEvent.count({ where: { action: 'staff.edit', detail: 'Ravi Kumar (made manager)' } })).toBe(1);
    expect((await call(owner, `/owner/staff/${r.id}`, { manager: false }, 'PATCH')).status).toBe(200);
    expect((await call(ravi, '/owner/today')).status).toBe(403);
    expect(await prisma.auditEvent.count({ where: { action: 'staff.edit', detail: 'Ravi Kumar (no longer manager)' } })).toBe(1);
    // Signed out gets 401, not a hint of what exists.
    expect((await call(null, '/owner/today')).status).toBe(401);
  });

  it('a manager of one shop can’t touch another shop', async () => {
    const other = { cookie: '' };
    const signup = await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Other Owner', mobile: '9811111111', password: 'other-pass-123' });
    expect([200, 201]).toContain(signup.status);
    const otherOwner = await prisma.user.findFirstOrThrow({ where: { mobile: '9811111111' } });
    const added = await call(other, '/owner/staff', { name: 'Other Staff', mobile: '9811111112', monthlySalaryRupees: 10000 });
    expect(added.status).toBe(201);
    const priya = await login('9000000005');
    expect((await call(priya, '/owner/marks', { userId: added.data.id, date: rules.todayIst(), status: 'Absent' })).status).toBe(404);
    expect((await call(priya, '/owner/staff')).data.people.some((p: any) => p.id === added.data.id || p.id === otherOwner.id)).toBe(false);
  });
});
