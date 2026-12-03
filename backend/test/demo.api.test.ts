// The demo shop, end to end through the API: 12 staff, two months of history, the month before last saved (so
// staff have a payslip to open) and last month left open. Runs on a throwaway Postgres (never the dev database).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port block (see advances.api.test.ts), since test files run side by side.
const PORT = 45440 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-demo-test-'));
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
async function login(mobile: string): Promise<Jar> {
  const jar = { cookie: '' };
  const r = await call(jar, '/auth/login', { mobile, password: 'demo-pass-123' });
  expect(r.status).toBe(200);
  return jar;
}

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('rollcall_demo_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_demo_test`;
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  execSync('npx prisma db push --skip-generate', { cwd: backend, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  ({ prisma } = await import('../src/lib/db.js'));
  rules = await import('../src/lib/rules.js');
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

describe('demo shop', () => {
  const months = () => {
    const thisMonth = rules.todayIst().slice(0, 7);
    const prevMonth = rules.nextMonth(thisMonth, -1);
    return { thisMonth, prevMonth, prev2Month: rules.nextMonth(prevMonth, -1) };
  };

  it('has 12 staff with logins 9000000002 to 9000000013, and the owner sees all of them', async () => {
    const owner = await login('9000000001');
    const staff = await prisma.user.findMany({ where: { role: 'Staff', business: { name: 'Demo Textiles (demo)' } }, orderBy: { mobile: 'asc' } });
    expect(staff).toHaveLength(12);
    expect(staff.map((s) => s.mobile)).toEqual(Array.from({ length: 12 }, (_, i) => `90000000${String(i + 2).padStart(2, '0')}`));
    const { prevMonth } = months();
    const grid = await call(owner, `/owner/month?month=${prevMonth}`);
    expect(grid.status).toBe(200);
    expect(grid.data.people).toHaveLength(12);
  });

  it('Suresh is the night watchman: Night 22:00–06:00, his nights on one date, and yesterday left open', async () => {
    const owner = await login('9000000001');
    const shifts = await call(owner, '/owner/shifts');
    expect(shifts.data.shifts.map((s: any) => [s.name, s.hours])).toEqual([['Evening', '12:00–21:00'], ['Night', '22:00–06:00 next day']]);
    const suresh = await prisma.user.findFirstOrThrow({ where: { name: 'Suresh Babu' }, include: { shift: true } });
    expect(suresh.shift?.name).toBe('Night');
    const punches = await prisma.punch.findMany({ where: { userId: suresh.id }, orderBy: [{ date: 'asc' }, { kind: 'asc' }] });
    const yesterday = rules.addDays(rules.todayIst(), -1);
    const earlier = punches.filter((p) => p.date < yesterday);
    expect(earlier.filter((p) => p.kind === 'In').every((p) => p.time >= '21:45' && p.time <= '22:40')).toBe(true);
    expect(earlier.filter((p) => p.kind === 'Out').every((p) => p.time >= '06:05' && p.time <= '06:14')).toBe(true);
    // Last month's register: his nights count as worked days with no overtime (8h to 8h 29m on an 8-hour shift).
    const { prevMonth } = months();
    const grid = await call(owner, `/owner/month?month=${prevMonth}`);
    const days = grid.data.people.find((p: any) => p.id === suresh.id).days;
    expect(days.filter((d: any) => d.status === 'Present').length).toBeGreaterThan(5);
    expect(days.some((d: any) => d.overtimeMinutes)).toBe(false);
    // Yesterday (when it was a working day) has his In and no Out, for the owner's "Still in" card.
    const y = punches.filter((p) => p.date === yesterday).map((p) => p.kind);
    expect(y.includes('Out')).toBe(false);
    // Month's "Days with no Out": at most Suresh's open night (after 14:00), never noise from the demo's punches.
    const now = await call(owner, '/owner/month');
    for (const list of [grid.data.noOut, now.data.noOut]) expect(list.every((p: any) => p.id === suresh.id && p.date === yesterday)).toBe(true);
  });

  it('the month before last is saved for everyone who worked then, matching Salaries to the paisa', async () => {
    const owner = await login('9000000001');
    const { prev2Month } = months();
    const r = await call(owner, `/owner/salaries?month=${prev2Month}`);
    expect(r.status).toBe(200);
    // Suresh joined last month, so 11 people were paid the month before.
    expect(r.data.rows).toHaveLength(11);
    expect(r.data.rows.map((x: any) => x.name)).not.toContain('Suresh Babu');
    expect(r.data.rows.every((x: any) => x.released && x.payslipId)).toBe(true);
    const slips = await prisma.payslip.findMany({ where: { month: prev2Month, status: 'Released' } });
    expect(slips).toHaveLength(11);
    expect(r.data.totalMinor).toBe(slips.reduce((s, x) => s + x.netMinor, 0));
    expect(slips.every((s) => s.netMinor > 0 && s.paidDays > 0)).toBe(true);
    expect(await prisma.auditEvent.count({ where: { action: 'payslip.release', detail: { contains: prev2Month } } })).toBe(11);
    // Saved means locked: a mark on that month is refused.
    const arjun = r.data.rows.find((x: any) => x.name === 'Arjun Gowda');
    const lockedDay = rules.datesOfMonth(prev2Month).find((d) => rules.weekday(d) !== 0)!;
    const mark = await call(owner, '/owner/marks', { userId: arjun.userId, date: lockedDay, status: 'Absent' });
    expect(mark.status).toBe(409);
  });

  it('last month is still open, with Suresh paid only from the day he joined', async () => {
    const owner = await login('9000000001');
    const { prevMonth } = months();
    const r = await call(owner, `/owner/salaries?month=${prevMonth}`);
    expect(r.data.rows).toHaveLength(12);
    expect(r.data.rows.some((x: any) => x.released)).toBe(false);
    const suresh = r.data.rows.find((x: any) => x.name === 'Suresh Babu');
    const deepa = r.data.rows.find((x: any) => x.name === 'Deepa Hegde');
    // Days 1–9 hold at least 7 working days he wasn't employed for.
    expect(suresh.paidDays + suresh.unpaidDays).toBeLessThanOrEqual(deepa.paidDays + deepa.unpaidDays - 6);
    expect(suresh.netMinor).toBeLessThan(1_300_000);
    expect(suresh.netMinor).toBeGreaterThan(0);
  });

  it('the saved month closed Arjun’s small advance and paid back Imran’s auto fare', async () => {
    const { prev2Month } = months();
    const advances = await prisma.advance.findMany({ include: { user: true, repayments: true } });
    const arjunAdv = advances.find((a) => a.user.name === 'Arjun Gowda')!;
    expect(arjunAdv).toMatchObject({ status: 'Repaid', amountMinor: 200_000 });
    expect(arjunAdv.repayments.map((x) => [x.month, x.amountMinor])).toEqual([[prev2Month, 200_000]]);
    expect(advances.find((a) => a.user.name === 'Ravi Kumar')!.status).toBe('Active');
    const fare = await prisma.expenseClaim.findFirstOrThrow({ where: { payMonth: prev2Month }, include: { user: true } });
    expect(fare).toMatchObject({ status: 'Paid', amountMinor: 22_000, user: { name: 'Imran Shaikh' } });
    const slip = await prisma.payslip.findUniqueOrThrow({ where: { id: fare.payslipId! } });
    expect(slip).toMatchObject({ month: prev2Month, reimbursementMinor: 22_000 });
  });

  it('staff open My pay and see last-but-one month’s payslip with its lines, and the PDF', async () => {
    const { prev2Month } = months();
    const arjun = await login('9000000006');
    const pay = await call(arjun, '/me/pay');
    expect(pay.status).toBe(200);
    const slip = pay.data.payslips.find((p: any) => p.month === prev2Month);
    expect(slip).toBeTruthy();
    expect(slip.breakdown.netMinor).toBe(slip.netMinor);
    expect(slip.breakdown.lines.some((l: any) => l.minus && l.amountMinor === 200_000)).toBe(true);
    const signed = slip.breakdown.lines.reduce((s: number, l: any) => s + (l.minus ? -l.amountMinor : l.amountMinor), 0);
    expect(signed).toBe(slip.netMinor);
    const adv = await call(arjun, '/me/advances');
    expect(adv.data.owedMinor).toBe(0);
    expect(adv.data.advances.map((a: any) => a.status)).toEqual(['Repaid']);
    const pdf = await fetch(`${base}/api/me/payslips/${slip.id}.pdf`, { headers: { cookie: arjun.cookie } });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toContain('pdf');
    // Suresh joined last month: no payslip yet, and that's fine.
    const suresh = await login('9000000013');
    expect((await call(suresh, '/me/pay')).data.payslips).toEqual([]);
  });
});
