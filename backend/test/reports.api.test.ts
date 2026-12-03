// Owner reports, end to end on the demo shop: month by month attendance, late, overtime and salary cost, matching the
// Month grid and Salaries exactly, the Excel download, and who may see it. Throwaway Postgres (never the dev database).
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
const PORT = 45450 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-reports-test-'));
const pg = new EmbeddedPostgres({ databaseDir: join(dir, 'pg'), user: 'postgres', password: 'postgres', port: PORT, persistent: false, onLog: () => {} });
const backend = fileURLToPath(new URL('..', import.meta.url));

let base = '';
let server: { close: () => void } | undefined;
let prisma: typeof import('../src/lib/db.js').prisma;
let rules: typeof import('../src/lib/rules.js');
let register: typeof import('../src/lib/register.js');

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
  await pg.createDatabase('rollcall_reports_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_reports_test`;
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  execSync('npx prisma db push --skip-generate', { cwd: backend, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  ({ prisma } = await import('../src/lib/db.js'));
  rules = await import('../src/lib/rules.js');
  register = await import('../src/lib/register.js');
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

describe('owner reports', () => {
  const months = () => {
    const thisMonth = rules.todayIst().slice(0, 7);
    const prevMonth = rules.nextMonth(thisMonth, -1);
    return { thisMonth, prevMonth, prev2Month: rules.nextMonth(prevMonth, -1) };
  };
  const reports = async (jar: Jar) => (await call(jar, '/owner/reports')).data.months as any[];

  it('covers the demo’s two months of history and this month so far, oldest first', async () => {
    const owner = await login('9000000001');
    const { thisMonth, prevMonth, prev2Month } = months();
    const list = await reports(owner);
    expect(list.map((m) => m.month)).toEqual([prev2Month, prevMonth, thisMonth]);
    expect(list.map((m) => m.finished)).toEqual([true, true, false]);
    // Suresh joined last month and Anita left on its 20th: 12 people the month before, 13 last month, 12 now.
    expect(list.map((m) => m.people)).toEqual([12, 13, 12]);
    expect(list[0]).toMatchObject({ savedPayslips: 12, payslips: 12 });
    expect(list[1]).toMatchObject({ savedPayslips: 0, payslips: 13 });
    // Only 3 months exist, so asking for 2 shows the last 2.
    expect((await call(owner, '/owner/reports?months=2')).data.months.map((m: any) => m.month)).toEqual([prevMonth, thisMonth]);
  });

  it('salary cost and net match Salaries (and the register’s cost to business) to the paisa', async () => {
    const owner = await login('9000000001');
    const list = await reports(owner);
    for (const m of list) {
      const sal = (await call(owner, `/owner/salaries?month=${m.month}`)).data;
      expect(m.netMinor).toBe(sal.totalMinor);
      expect(m.costMinor).toBe(sal.rows.reduce((s: number, r: any) => s + register.costToBusinessMinor(r), 0));
      for (const p of m.staff) {
        const r = sal.rows.find((x: any) => x.userId === p.userId);
        expect(p.netMinor).toBe(r.netMinor);
        expect(p.saved).toBe(r.released);
      }
    }
    expect(list[0].costMinor).toBeGreaterThan(list[0].netMinor * 0.9);
  });

  it('late days, overtime and attendance match the Month grid', async () => {
    const owner = await login('9000000001');
    const { prevMonth } = months();
    const m = (await reports(owner)).find((x) => x.month === prevMonth);
    const grid = (await call(owner, `/owner/month?month=${prevMonth}`)).data;
    const all = grid.people.flatMap((p: any) => p.days);
    expect(m.lateDays).toBe(all.filter((d: any) => d.status === 'Late' && !d.dayOff).length);
    expect(m.absentDays).toBe(all.filter((d: any) => d.status === 'Absent' && !d.dayOff).length);
    expect(m.overtimeMinutes).toBe(all.reduce((s: number, d: any) => s + (d.overtimeMinutes ?? 0), 0));
    expect(m.lateDays).toBeGreaterThan(0);
    expect(m.overtimeMinutes).toBeGreaterThan(0);
    expect(m.attendancePct).toBe(Math.round((m.attendedDays / m.workingDays) * 100));
    expect(m.attendancePct).toBeGreaterThan(50);
    expect(m.attendancePct).toBeLessThanOrEqual(100);
    // The month's totals are the sum of its people.
    expect(m.lateDays).toBe(m.staff.reduce((s: number, p: any) => s + p.lateDays, 0));
    expect(m.workingDays).toBe(m.staff.reduce((s: number, p: any) => s + p.workingDays, 0));
    // Suresh was only there from the 10th, so he had fewer working days than Deepa.
    const suresh = m.staff.find((p: any) => p.name === 'Suresh Babu');
    const deepa = m.staff.find((p: any) => p.name === 'Deepa Hegde');
    expect(suresh.workingDays).toBeLessThanOrEqual(deepa.workingDays - 6);
  });

  it('downloads as Excel with a sheet by month and a sheet by person', async () => {
    const owner = await login('9000000001');
    const list = await reports(owner);
    const res = await fetch(`${base}/api/owner/reports.xlsx`, { headers: { cookie: owner.cookie } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('spreadsheetml');
    expect(res.headers.get('content-disposition')).toContain('Reports-Demo-Textiles');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['By month', 'By person']);
    const byMonth = wb.getWorksheet('By month')!;
    const head = (byMonth.getRow(1).values as unknown[]).slice(1);
    const at = (row: number, title: string) => byMonth.getRow(row).getCell(head.indexOf(title) + 1).value;
    expect(at(2, 'Month')).toBe(register.monthTitle(list[0].month));
    expect(at(2, 'Salary cost (Rs)')).toBe(list[0].costMinor / 100);
    expect(at(3, 'Late days')).toBe(list[1].lateDays);
    expect(at(4, 'Figures')).toBe('So far');
    const byPerson = wb.getWorksheet('By person')!;
    expect(byPerson.actualRowCount - 1).toBe(list.reduce((s, m) => s + m.staff.length, 0));
  });

  it('only the owner sees reports, only for their own business, and a bad month count is refused', async () => {
    expect((await call(null, '/owner/reports')).status).toBe(401);
    const staff = await login('9000000002');
    expect((await call(staff, '/owner/reports')).status).toBe(403);
    expect((await fetch(`${base}/api/owner/reports.xlsx`, { headers: { cookie: staff.cookie } })).status).toBe(403);
    const owner = await login('9000000001');
    expect((await call(owner, '/owner/reports?months=13')).status).toBe(400);
    expect((await call(owner, '/owner/reports?months=abc')).status).toBe(400);
    const other: Jar = { cookie: '' };
    expect((await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Other Owner', mobile: '9811111111', password: 'other-pass-123' })).status).toBe(201);
    const theirs = (await call(other, '/owner/reports')).data.months;
    expect(theirs).toHaveLength(1);
    expect(theirs[0]).toMatchObject({ month: months().thisMonth, people: 0, costMinor: 0, attendancePct: null, staff: [] });
  });

  it('someone switched off keeps their saved month’s cost but drops out of the months after they left', async () => {
    const owner = await login('9000000001');
    const { prevMonth, prev2Month } = months();
    const before = await reports(owner);
    const arjun = before[0].staff.find((p: any) => p.name === 'Arjun Gowda');
    expect((await call(owner, `/owner/staff/${arjun.userId}`, { active: false }, 'PATCH')).status).toBe(200);
    // Marked as left today, he worked all of last month, so that open month still pays him.
    const leftToday = (await reports(owner)).find((m) => m.month === prevMonth);
    expect(leftToday.people).toBe(13);
    expect(leftToday.staff.some((p: any) => p.userId === arjun.userId)).toBe(true);
    // Say he really left on the last day of the saved month: from then on he is off.
    const [y, m] = prev2Month.split('-').map(Number);
    await prisma.user.update({ where: { id: arjun.userId }, data: { leftOn: `${prev2Month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` } });
    const after = await reports(owner);
    const saved = after.find((m) => m.month === prev2Month);
    expect(saved.costMinor).toBe(before[0].costMinor);
    // His attendance that month still counts (he was there all month), as before he left.
    expect(saved.staff.find((p: any) => p.userId === arjun.userId)).toMatchObject({ costMinor: arjun.costMinor, saved: true, workingDays: arjun.workingDays, lateDays: arjun.lateDays });
    expect(arjun.workingDays).toBeGreaterThan(20);
    const open = after.find((m) => m.month === prevMonth);
    expect(open.people).toBe(12);
    expect(open.staff.some((p: any) => p.userId === arjun.userId)).toBe(false);
  });

  it('Salaries still shows a switched-off person’s saved payslip, read-only, so its total matches Reports', async () => {
    // Runs after the test above, so Arjun is already switched off.
    const owner = await login('9000000001');
    const { prevMonth, prev2Month } = months();
    const list = await reports(owner);
    const saved = (await call(owner, `/owner/salaries?month=${prev2Month}`)).data;
    const arjun = saved.rows.find((r: any) => r.name === 'Arjun Gowda');
    expect(arjun).toMatchObject({ released: true, leftNote: 'Switched off since' });
    expect(arjun.payslipId).toBeTruthy();
    // Arjun, and Anita (the demo's leaver), both saved that month before leaving.
    expect(saved.rows.filter((r: any) => r.leftNote).map((r: any) => r.name).sort()).toEqual(['Anita Joseph', 'Arjun Gowda']);
    expect(saved.rows.filter((r: any) => !r.leftNote).every((r: any) => r.leftNote === null)).toBe(true);
    expect(saved.totalMinor).toBe(list.find((m) => m.month === prev2Month).netMinor);
    // The owner can still open the payslip PDF.
    expect((await fetch(`${base}/api/owner/payslips/${arjun.payslipId}.pdf`, { headers: { cookie: owner.cookie } })).status).toBe(200);
    // Saving it again does nothing: it is already saved.
    expect((await call(owner, '/owner/salaries/release', { month: prev2Month, userIds: [arjun.userId] })).data.released).toBe(0);
    // In the month not yet saved (after the day he left) he is simply gone (nothing was paid to him).
    const open = (await call(owner, `/owner/salaries?month=${prevMonth}`)).data;
    expect(open.rows.some((r: any) => r.name === 'Arjun Gowda')).toBe(false);
    expect(open.totalMinor).toBe(list.find((m) => m.month === prevMonth).netMinor);
  });
});
