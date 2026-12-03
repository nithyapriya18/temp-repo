// End-to-end API test for the payslip breakdown on staff "My pay": each saved payslip comes with its lines (the
// same lines as its PDF) and sums that add up to the net the owner saw on Salaries, against a throwaway Postgres
// made just for this run (its own temp folder and port; never the dev database).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port block (see advances.api.test.ts), since test files run side by side.
const PORT = 45430 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-mypay-test-'));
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

type Line = { label: string; amountMinor: number; minus: boolean };
type Breakdown = { payType: string; rateMinor: number; workingDays: number; paidDays: number; unpaidDays: number; workedMinutes: number; lines: Line[];
  earnedMinor: number; deductionsMinor: number; claimsMinor: number; netMinor: number; employer: { pfMinor: number; esiMinor: number } };
type Slip = { id: string; month: string; netMinor: number; breakdown: Breakdown };
type Row = { userId: string; netMinor: number; pfMinor: number; advanceDeductionMinor: number; unpaidDays: number };

describe('My pay payslip breakdown, end to end', () => {
  const owner: Jar = { cookie: '' };
  const asha: Jar = { cookie: '' };
  const hari: Jar = { cookie: '' };
  const ids: Record<string, string> = {};
  let lastMonth = '';
  let ashaRow: Row;

  it('setup: Asha (monthly, Travel, PF, an absent day, overtime, an advance) and Hari (hourly); payslips saved', async () => {
    lastMonth = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    const work = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Breakdown Stores', name: 'Bina Owner', mobile: '9655555551', password: 'owner-pass-1' })).status).toBe(201);
    const add = async (key: string, jar: Jar, pass: string, body: Record<string, unknown>) => {
      const r = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { joiningDate: '2026-01-01', ...body });
      expect(r.status).toBe(201);
      ids[key] = r.data.id;
      await call(jar, '/auth/login', { mobile: body.mobile, password: r.data.tempPassword });
      expect((await call(jar, '/auth/password', { password: pass })).status).toBe(200);
    };
    await add('asha', asha, 'asha-pass-1', { name: 'Asha Rao', mobile: '9688888881', monthlySalaryRupees: 20000, allowances: [{ name: 'Travel', rupees: 1000 }] });
    await add('hari', hari, 'hari-pass-1', { name: 'Hari Das', mobile: '9688888882', monthlySalaryRupees: 100, payType: 'Hourly' });
    expect((await call(owner, '/owner/business', { pfEnabled: true, overtimeRate: 1.5 }, 'PATCH')).status).toBe(200);
    const businessId = (await prisma.user.findUniqueOrThrow({ where: { id: ids.asha } })).businessId;
    await prisma.punch.createMany({ data: work.flatMap((date) => Object.values(ids).flatMap((userId) => [
      { businessId, userId, date, kind: 'In', time: '09:00' }, { businessId, userId, date, kind: 'Out', time: '18:00' }])) });
    expect((await call(owner, '/owner/marks', { userId: ids.asha, date: work[2], status: 'Absent' })).status).toBeLessThan(300);
    await prisma.punch.updateMany({ where: { userId: ids.asha, date: work[5], kind: 'Out' }, data: { time: '20:00' } });
    expect((await call(owner, '/owner/advances', { userId: ids.asha, amountRupees: 3000, monthlyRupees: 1000, startMonth: lastMonth, reason: 'Rent' })).status).toBe(201);

    // Before anything is saved, My pay has no payslips.
    expect((await call<{ payslips: Slip[] }>(asha, '/me/pay')).data.payslips).toEqual([]);
    const s = await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${lastMonth}`);
    ashaRow = s.data.rows.find((r) => r.userId === ids.asha)!;
    expect(ashaRow.advanceDeductionMinor).toBe(100_000);
    expect((await call(owner, '/owner/salaries/release', { month: lastMonth, userIds: [ids.asha, ids.hari] })).data.released).toBe(2);
  }, 30_000);

  it('Asha sees each line of her payslip, and the sums come to the net the owner saved', async () => {
    const { status, data } = await call<{ payslips: Slip[] }>(asha, '/me/pay');
    expect(status).toBe(200);
    expect(data.payslips).toHaveLength(1);
    const slip = data.payslips[0];
    const b = slip.breakdown;
    expect(slip.month).toBe(lastMonth);
    expect(b.netMinor).toBe(ashaRow.netMinor);
    expect(slip.netMinor).toBe(ashaRow.netMinor);
    expect(b).toMatchObject({ payType: 'Monthly', rateMinor: 2_000_000, unpaidDays: 1, paidDays: b.workingDays - 1 });
    const labels = b.lines.map((l) => l.label);
    expect(labels).toEqual(['Monthly salary (earned share)', 'Overtime pay (2h)', 'Travel allowance', 'Unpaid days (1)', 'Professional tax', 'Provident fund (PF, 12%)', 'Advance repayment']);
    expect(b.lines.find((l) => l.label === 'Advance repayment')).toEqual({ label: 'Advance repayment', amountMinor: 100_000, minus: true });
    expect(b.lines.find((l) => l.label === 'Provident fund (PF, 12%)')!.amountMinor).toBe(ashaRow.pfMinor);
    // Lines add up: pluses − minuses = net, and earned − taken off + claims = net.
    const signed = b.lines.reduce((t, l) => t + (l.minus ? -l.amountMinor : l.amountMinor), 0);
    expect(signed).toBe(b.netMinor);
    expect(b.earnedMinor - b.deductionsMinor + b.claimsMinor).toBe(b.netMinor);
    expect(b.employer.pfMinor).toBe(ashaRow.pfMinor);
  });

  it('Hari sees hours, not unpaid days; the figures stay as saved after a pay change', async () => {
    const b = (await call<{ payslips: Slip[] }>(hari, '/me/pay')).data.payslips[0].breakdown;
    expect(b.payType).toBe('Hourly');
    expect(b.rateMinor).toBe(10_000);
    expect(b.workedMinutes).toBeGreaterThan(0);
    expect(b.lines[0].label).toMatch(/^Pay for \d+h/);
    expect(b.lines.some((l) => l.label.startsWith('Unpaid'))).toBe(false);
    expect(b.lines.reduce((t, l) => t + (l.minus ? -l.amountMinor : l.amountMinor), 0)).toBe(b.netMinor);

    const before = (await call<{ payslips: Slip[] }>(asha, '/me/pay')).data.payslips[0].breakdown;
    expect((await call(owner, `/owner/staff/${ids.asha}`, { monthlySalaryRupees: 30000, allowances: [] }, 'PATCH')).status).toBe(200);
    const after = (await call<{ payslips: Slip[] }>(asha, '/me/pay')).data.payslips[0].breakdown;
    expect(after).toEqual(before);
  });

  it('each person sees only their own payslips; the PDF still opens', async () => {
    const mine = (await call<{ payslips: Slip[] }>(asha, '/me/pay')).data.payslips;
    const his = (await call<{ payslips: Slip[] }>(hari, '/me/pay')).data.payslips;
    expect(mine.map((s) => s.id)).not.toContain(his[0].id);
    const pdf = await fetch(`${base}/api/me/payslips/${mine[0].id}.pdf`, { headers: { cookie: asha.cookie } });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toMatch(/pdf/);
    const notMine = await fetch(`${base}/api/me/payslips/${his[0].id}.pdf`, { headers: { cookie: asha.cookie } });
    expect(notMine.status).toBe(404);
    expect((await call(null, '/me/pay')).status).toBe(401);
  });
});
