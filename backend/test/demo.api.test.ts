// The demo shop, end to end through the API: 12 staff plus one who left last month, two months of history, the month before last saved (so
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

  it('has 12 staff with logins 9000000002 to 9000000013 plus Anita (9000000014), who has left', async () => {
    const staff = await prisma.user.findMany({ where: { role: 'Staff', business: { name: 'Demo Textiles (demo)' } }, orderBy: { mobile: 'asc' } });
    expect(staff).toHaveLength(13);
    expect(staff.map((s) => s.mobile)).toEqual(Array.from({ length: 13 }, (_, i) => `90000000${String(i + 2).padStart(2, '0')}`));
    expect(staff.filter((s) => !s.active).map((s) => s.name)).toEqual(['Anita Joseph']);
    // A leaver can't sign in.
    expect((await call({ cookie: '' }, '/auth/login', { mobile: '9000000014', password: 'demo-pass-123' })).status).not.toBe(200);
  });

  it('Anita left on the 20th of last month: her last salary waits on Salaries, and her papers and details are still kept', async () => {
    const owner = await login('9000000001');
    const { thisMonth, prevMonth, prev2Month } = months();
    const lastDay = `${prevMonth}-20`;
    const anita = await prisma.user.findFirstOrThrow({ where: { name: 'Anita Joseph' } });
    expect(anita).toMatchObject({ active: false, leftOn: lastDay });
    // Signed out, like Mark as left does.
    expect(anita.sessionVersion).toBe((await prisma.user.findFirstOrThrow({ where: { name: 'Deepa Hegde' } })).sessionVersion + 1);
    // No punches after her last day.
    const punches = await prisma.punch.findMany({ where: { userId: anita.id } });
    expect(punches.length).toBeGreaterThan(20);
    expect(punches.every((p) => p.date <= lastDay)).toBe(true);
    // Logged the way the owner's Mark as left logs it.
    const ev = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'staff.edit', detail: { startsWith: 'Anita Joseph' } } });
    expect(ev.detail).toBe(`Anita Joseph (marked as left, last day ${rules.dayWords(lastDay)})`);
    // Last month's Salaries: paid only up to the 20th, with nothing counted as absent after it, and not yet saved.
    const sal = (await call(owner, `/owner/salaries?month=${prevMonth}`)).data;
    const row = sal.rows.find((r: any) => r.userId === anita.id);
    const deepa = sal.rows.find((r: any) => r.name === 'Deepa Hegde');
    expect(row).toMatchObject({ leftOn: lastDay, released: false });
    expect(row.paidDays + row.unpaidDays).toBeLessThan(deepa.paidDays + deepa.unpaidDays);
    expect(row.netMinor).toBeGreaterThan(0);
    expect(row.netMinor).toBeLessThan(1_300_000);
    // Not on this month's; the month before last paid her in full and is saved.
    expect((await call(owner, `/owner/salaries?month=${thisMonth}`)).data.rows.some((r: any) => r.userId === anita.id)).toBe(false);
    const saved = (await call(owner, `/owner/salaries?month=${prev2Month}`)).data.rows.find((r: any) => r.userId === anita.id);
    expect(saved).toMatchObject({ released: true });
    // The Staff list: left, last salary not saved, one paper, bank details and contact still kept.
    const { keptAfterLeaving, leftRowNote, leavingCard } = await import('../../frontend/src/leaving');
    const p = (await call(owner, '/owner/staff')).data.people.find((x: any) => x.id === anita.id);
    expect(p).toMatchObject({ active: false, leftOn: lastDay, lastSavedMonth: prev2Month, documents: 1 });
    expect(p.bankAccount).toBeTruthy();
    expect(leftRowNote(keptAfterLeaving(p), p.leftOn, p.lastSavedMonth)).toBe('Last salary not saved yet · Still keeping 1 paper, bank details and contact and address');
    expect(leavingCard('Anita', p.leftOn, p.lastSavedMonth, keptAfterLeaving(p)).removeLabel).toBe('Remove anyway');
    // Saving her last payslip (last month is in the past, so the normal save) clears the reminder.
    expect((await call(owner, '/owner/salaries/release', { month: prevMonth, userIds: [anita.id] })).data.released).toBe(1);
    const after = (await call(owner, '/owner/staff')).data.people.find((x: any) => x.id === anita.id);
    expect(after.lastSavedMonth).toBe(prevMonth);
    expect(leftRowNote(keptAfterLeaving(after), after.leftOn, after.lastSavedMonth)).toBe('Still keeping 1 paper, bank details and contact and address');
    // Put back as it was, so the tests below see last month open.
    await prisma.payslip.deleteMany({ where: { userId: anita.id, month: prevMonth } });
  });

  it('the Month grid and the day board show Anita for the days she was here, so her last month can be checked and fixed', async () => {
    const owner = await login('9000000001');
    const { thisMonth, prevMonth } = months();
    const lastDay = `${prevMonth}-20`;
    const grid = await call(owner, `/owner/month?month=${prevMonth}`);
    expect(grid.status).toBe(200);
    expect(grid.data.people).toHaveLength(13);
    const anita = grid.data.people.find((p: any) => p.name === 'Anita Joseph');
    expect(anita.leftOn).toBe(lastDay);
    expect(grid.data.people.filter((p: any) => p.leftOn).map((p: any) => p.name)).toEqual(['Anita Joseph']);
    // After her last day: Off, never Absent. Up to it: real days (some worked).
    const after = anita.days.filter((d: any) => d.date > lastDay);
    expect(after.length).toBeGreaterThan(0);
    expect(after.every((d: any) => d.status === 'Off' && d.notEmployed)).toBe(true);
    expect(anita.days.filter((d: any) => d.date <= lastDay && (d.status === 'Present' || d.status === 'Late')).length).toBeGreaterThan(10);
    // Gone from this month's grid.
    const now = await call(owner, `/owner/month?month=${thisMonth}`);
    expect(now.data.people.some((p: any) => p.name === 'Anita Joseph')).toBe(false);
    expect(now.data.people).toHaveLength(12);
    // The day board (where a day is fixed) has her on her last day, not the day after, and not today.
    const board = async (date: string) => (await call(owner, `/owner/today?date=${date}`)).data;
    const names = (d: any) => d.people.map((p: any) => p.name);
    expect(names(await board(lastDay))).toContain('Anita Joseph');
    expect(names(await board(rules.addDays(lastDay, 1)))).not.toContain('Anita Joseph');
    expect(names(await board(rules.todayIst()))).not.toContain('Anita Joseph');
    // And the owner can fix one of her days before her last payslip is saved.
    const day = anita.days.find((d: any) => d.date <= lastDay && d.status === 'Present');
    expect((await call(owner, '/owner/marks', { userId: anita.id, date: day.date, status: 'HalfDay', note: 'Left early (demo test)' })).status).toBe(200);
    const row = (await call(owner, `/owner/salaries?month=${prevMonth}`)).data.rows.find((r: any) => r.userId === anita.id);
    expect(row.unpaidDays).toBeGreaterThanOrEqual(0.5);
    expect((await call(owner, '/owner/marks', { userId: anita.id, date: day.date, status: 'Clear' })).status).toBe(200);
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
    // Suresh joined last month, so 12 people were paid the month before (Anita too: she left last month).
    expect(r.data.rows).toHaveLength(12);
    expect(r.data.rows.map((x: any) => x.name)).not.toContain('Suresh Babu');
    expect(r.data.rows.map((x: any) => x.name)).toContain('Anita Joseph');
    expect(r.data.rows.every((x: any) => x.released && x.payslipId)).toBe(true);
    const slips = await prisma.payslip.findMany({ where: { month: prev2Month, status: 'Released' } });
    expect(slips).toHaveLength(12);
    expect(r.data.totalMinor).toBe(slips.reduce((s, x) => s + x.netMinor, 0));
    expect(slips.every((s) => s.netMinor > 0 && s.paidDays > 0)).toBe(true);
    expect(await prisma.auditEvent.count({ where: { action: 'payslip.release', detail: { contains: prev2Month } } })).toBe(12);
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
    // The 12 still here plus Anita's last salary.
    expect(r.data.rows).toHaveLength(13);
    expect(r.data.rows.some((x: any) => x.released)).toBe(false);
    const suresh = r.data.rows.find((x: any) => x.name === 'Suresh Babu');
    const deepa = r.data.rows.find((x: any) => x.name === 'Deepa Hegde');
    // Days 1–9 hold at least 7 working days he wasn't employed for.
    expect(suresh.paidDays + suresh.unpaidDays).toBeLessThanOrEqual(deepa.paidDays + deepa.unpaidDays - 6);
    // Paid the share of the month from the 10th, not the whole ₹13,000 (the bug before round 40): his days on the
    // books over the month's working days, which is what Deepa (here all month) has.
    const monthDays = deepa.paidDays + deepa.unpaidDays;
    expect(suresh.grossMinor).toBe(Math.round((1_300_000 * (suresh.paidDays + suresh.unpaidDays)) / monthDays));
    expect(suresh.grossMinor).toBeLessThan(1_300_000);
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
