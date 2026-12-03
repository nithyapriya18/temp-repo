// End-to-end API test for the salary register (one month as Excel: every earning and deduction, totals, employer
// cost, matching Salaries to the paisa, and still listing someone paid that month who has since left), against a
// throwaway Postgres made just for this run (its own temp folder and port; never the dev database).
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
const PORT = 45420 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-register-test-'));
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

type Row = { userId: string; name: string; netMinor: number; released: boolean; leftNote: string | null };
type Register = { status: number; type: string | null; disposition: string | null; title: string[]; head: string[]; people: Record<string, Record<string, unknown>>; total: Record<string, unknown> };

describe('Salary register, end to end', () => {
  const owner: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  const ashaJar: Jar = { cookie: '' };
  const ids: Record<string, string> = {};
  let businessId = '';
  let lastMonth = '';

  const salaries = async () => (await call<{ rows: Row[]; totalMinor: number }>(owner, `/owner/salaries?month=${lastMonth}`)).data;

  /** Downloads the register and reads it back as { person: { column: value } }. */
  async function register(jar: Jar, month: string): Promise<Register> {
    const res = await fetch(`${base}/api/owner/salary-register.xlsx?month=${month}`, { headers: { cookie: jar.cookie } });
    const out: Register = { status: res.status, type: res.headers.get('content-type'), disposition: res.headers.get('content-disposition'), title: [], head: [], people: {}, total: {} };
    if (res.status !== 200) return out;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    const lines = ws.getSheetValues().slice(1).map((r) => ((r as unknown[] | undefined) ?? []).slice(1));
    out.title = lines.slice(0, 3).map((l) => String(l[0]));
    out.head = lines[4] as string[];
    for (const l of lines.slice(5)) {
      if (!l.length || l[0] == null) break;
      const named = Object.fromEntries(out.head.map((h, i) => [h, l[i] ?? '']));
      if (l[0] === 'Total') { out.total = named; break; }
      out.people[String(l[0])] = named;
    }
    return out;
  }

  it('setup: monthly with an allowance, daily, hourly, and one who will leave; PF on', async () => {
    lastMonth = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    const work = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Ledger Stores', name: 'Lata Owner', mobile: '9644444441', password: 'owner-pass-1' })).status).toBe(201);
    expect((await call(other, '/auth/signup', { businessName: 'Other Ledger', name: 'Om Other', mobile: '9644444442', password: 'other-pass-1' })).status).toBe(201);
    const add = async (key: string, body: Record<string, unknown>) => {
      const r = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { joiningDate: '2026-01-01', ...body });
      expect(r.status).toBe(201);
      ids[key] = r.data.id;
      return r.data;
    };
    const asha = await add('asha', { name: 'Asha Rao', mobile: '9677777771', designation: 'Cashier', monthlySalaryRupees: 20000, allowances: [{ name: 'Travel', rupees: 1000 }] });
    await add('devi', { name: 'Devi Rao', mobile: '9677777772', monthlySalaryRupees: 700, payType: 'Daily' });
    await add('hari', { name: 'Hari Das', mobile: '9677777773', monthlySalaryRupees: 100, payType: 'Hourly' });
    await add('kamal', { name: 'Kamal Nath', mobile: '9677777774', monthlySalaryRupees: 15000 });
    await call(ashaJar, '/auth/login', { mobile: '9677777771', password: asha.tempPassword });
    expect((await call(ashaJar, '/auth/password', { password: 'asha-pass-1' })).status).toBe(200);
    expect((await call(owner, '/owner/business', { pfEnabled: true }, 'PATCH')).status).toBe(200);
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: ids.asha } })).businessId;
    await prisma.punch.createMany({ data: work.flatMap((date) => Object.values(ids).flatMap((userId) => [
      { businessId, userId, date, kind: 'In', time: '09:00' }, { businessId, userId, date, kind: 'Out', time: '18:00' }])) });
    // Asha is away one day, and stays 2 hours late another (overtime is recorded; the business pays it 1.5×).
    expect((await call(owner, '/owner/business', { overtimeRate: 1.5 }, 'PATCH')).status).toBe(200);
    expect((await call(owner, '/owner/marks', { userId: ids.asha, date: work[2], status: 'Absent' })).status).toBeLessThan(300);
    await prisma.punch.updateMany({ where: { userId: ids.asha, date: work[5], kind: 'Out' }, data: { time: '20:00' } });
  }, 30_000); // three sign-ups and four staff (bcrypt), while the other API suites run in parallel

  it('the register matches Salaries to the paisa, with every column adding up', async () => {
    const reg = await register(owner, lastMonth);
    expect(reg.status).toBe(200);
    expect(reg.type).toMatch(/spreadsheetml/);
    expect(reg.disposition).toBe(`attachment; filename="Salary-register-Ledger-Stores-${lastMonth}.xlsx"`);
    expect(reg.title[0]).toBe('Ledger Stores');
    expect(reg.title[1]).toMatch(/^Salary register · \w+ \d{4}$/);
    expect(reg.title[2]).toBe('0 of 4 payslips saved. The others are worked out from attendance now and change if a day changes, until saved.');
    expect(reg.head).toContain('Travel (Rs)');
    expect(Object.keys(reg.people)).toEqual(['Asha Rao', 'Devi Rao', 'Hari Das', 'Kamal Nath']);

    const s = await salaries();
    for (const r of s.rows) {
      const p = reg.people[r.name];
      expect(p['Net pay (Rs)']).toBe(r.netMinor / 100);
      expect(p.Payslip).toBe('Not saved yet');
      // Gross earned − deductions + claims = net; cost = gross earned + employer shares.
      expect(Number(p['Gross earned (Rs)']) - Number(p['Total deductions (Rs)']) + Number(p['Claims paid back (Rs)'])).toBeCloseTo(Number(p['Net pay (Rs)']), 2);
      expect(Number(p['Cost to business (Rs)'])).toBeCloseTo(Number(p['Gross earned (Rs)']) + Number(p['Employer PF (Rs)']) + Number(p['Employer ESI (Rs)']), 2);
    }
    expect(reg.total['Net pay (Rs)']).toBe(s.totalMinor / 100);

    const asha = reg.people['Asha Rao'];
    expect(asha).toMatchObject({ Designation: 'Cashier', 'Paid by': 'Month', 'Rate (Rs)': 20000, 'Unpaid days': 1, 'Overtime (hours)': 2 });
    expect(Number(asha['Unpaid cut (Rs)'])).toBeGreaterThan(0);
    expect(Number(asha['Overtime pay (Rs)'])).toBeGreaterThan(0);
    expect(Number(asha['Travel (Rs)'])).toBeLessThan(1000); // the absent day cuts the allowance share too
    expect(Number(asha['PF (Rs)'])).toBeGreaterThan(0);
    expect(asha['PF (Rs)']).toBe(asha['Employer PF (Rs)']);
    expect(reg.people['Devi Rao']).toMatchObject({ 'Paid by': 'Day', 'Rate (Rs)': 700, 'Hours paid': '', 'Travel (Rs)': 0 });
    expect(reg.people['Hari Das']).toMatchObject({ 'Paid by': 'Hour', 'Rate (Rs)': 100, 'Paid days': '' });
    expect(Number(reg.people['Hari Das']['Hours paid'])).toBeGreaterThan(0);
    // Totals add each column.
    const sum = (col: string) => Math.round(Object.values(reg.people).reduce((t, p) => t + Number(p[col] || 0) * 100, 0)) / 100;
    for (const col of ['Pay (Rs)', 'Overtime pay (Rs)', 'Allowances (Rs)', 'PF (Rs)', 'Employer PF (Rs)', 'Gross earned (Rs)', 'Cost to business (Rs)']) expect(reg.total[col]).toBe(sum(col));
  });

  it('someone paid that month and switched off later stays on the register, as saved', async () => {
    expect((await call(owner, '/owner/salaries/release', { month: lastMonth, userIds: [ids.kamal] })).data.released).toBe(1);
    const kamalNet = (await salaries()).rows.find((r) => r.userId === ids.kamal)!.netMinor;
    expect((await call(owner, `/owner/staff/${ids.kamal}`, { active: false }, 'PATCH')).status).toBe(200);
    const s = await salaries();
    // Salaries still shows his saved payslip, marked as switched off, so its total is what was really paid.
    expect(s.rows.find((r) => r.name === 'Kamal Nath')).toMatchObject({ released: true, netMinor: kamalNet, leftNote: 'Switched off since' });
    const reg = await register(owner, lastMonth);
    expect(Object.keys(reg.people)).toEqual(['Asha Rao', 'Devi Rao', 'Hari Das', 'Kamal Nath']);
    expect(reg.people['Kamal Nath']).toMatchObject({ Payslip: 'Saved', 'Net pay (Rs)': kamalNet / 100 });
    expect(reg.total['Net pay (Rs)']).toBe(s.totalMinor / 100);
    expect(reg.title[2]).toMatch(/^1 of 4 payslips saved/);
  });

  it('saved payslips keep their figures after a pay change; all saved says final', async () => {
    expect((await call(owner, '/owner/salaries/release', { month: lastMonth, userIds: [ids.asha, ids.devi, ids.hari] })).data.released).toBe(3);
    const before = await register(owner, lastMonth);
    expect(before.title[2]).toBe('All 4 payslips saved: these figures are final.');
    expect((await call(owner, `/owner/staff/${ids.asha}`, { monthlySalaryRupees: 30000, allowances: [] }, 'PATCH')).status).toBe(200);
    const after = await register(owner, lastMonth);
    expect(after.people['Asha Rao']).toEqual(before.people['Asha Rao']);
    expect(after.total).toEqual(before.total);
  });

  it('this month says figures so far; a bad month, staff and other businesses are refused', async () => {
    const now = await register(owner, rules.todayIst().slice(0, 7));
    expect(now.status).toBe(200);
    expect(now.title[2]).toMatch(/^Month not over yet/);
    expect((await call(owner, '/owner/salary-register.xlsx?month=2026-13')).status).toBe(400);
    expect((await call(owner, '/owner/salary-register.xlsx')).data).toEqual({ error: 'Pick the month for the salary register.' });
    expect((await register(ashaJar, lastMonth)).status).toBe(403);
    expect((await call(null, `/owner/salary-register.xlsx?month=${lastMonth}`)).status).toBe(401);
    const theirs = await register(other, lastMonth);
    expect(theirs.status).toBe(200);
    expect(theirs.people).toEqual({});
    expect(theirs.title[2]).toBe('Nobody had pay set for this month.');
    expect(theirs.total['Net pay (Rs)']).toBe(0);
  });
});
