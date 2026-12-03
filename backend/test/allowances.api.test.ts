// End-to-end API test for allowances (set on the staff form, checked, audited, paid in proportion on the salary,
// fixed on the saved payslip, shown to the person and in Excel), against a throwaway Postgres made just for this
// run (its own temp folder and port; never the dev database).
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
const PORT = 45400 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-allowances-test-'));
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

type Row = { userId: string; netMinor: number; allowanceMinor: number; allowanceLines: { name: string; amountMinor: number }[]; released: boolean; payslipId: string | null };

describe('Allowances, end to end', () => {
  const owner: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  const ashaJar: Jar = { cookie: '' };
  let asha = ''; // ₹14,000 + Travel ₹1,000 + Food ₹500, present every working day
  let ravi = ''; // ₹12,000, no allowances to start with
  let businessId = '';
  let lastMonth = '';
  let work: string[] = [];

  const rows = async () => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${lastMonth}`)).data.rows;
  const row = async (id: string) => (await rows()).find((r) => r.userId === id)!;

  it('setup: the owner adds Asha with two allowances and Ravi with none', async () => {
    lastMonth = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    work = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Allowance Stores', name: 'Sita Owner', mobile: '9644444441', password: 'owner-pass-1' })).status).toBe(201);
    expect((await call(other, '/auth/signup', { businessName: 'Other Stores', name: 'Omar Other', mobile: '9644444442', password: 'other-pass-1' })).status).toBe(201);
    const a = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Asha Rao', mobile: '9677777771', monthlySalaryRupees: 14000, joiningDate: '2026-01-01',
      allowances: [{ name: 'Travel', rupees: 1000 }, { name: ' Food ', rupees: 500 }] });
    expect(a.status).toBe(201);
    asha = a.data.id;
    await call(ashaJar, '/auth/login', { mobile: '9677777771', password: a.data.tempPassword });
    expect((await call(ashaJar, '/auth/password', { password: 'asha-pass-1' })).status).toBe(200);
    const r = await call<{ id: string }>(owner, '/owner/staff', { name: 'Ravi Kumar', mobile: '9677777772', monthlySalaryRupees: 12000, joiningDate: '2026-01-01' });
    ravi = r.data.id;
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: asha } })).businessId;
    await prisma.punch.createMany({ data: work.flatMap((date) => [asha, ravi].flatMap((userId) => [
      { businessId, userId, date, kind: 'In', time: '09:20', distanceMeters: 5 }, { businessId, userId, date, kind: 'Out', time: '18:20', distanceMeters: 5 }])) });

    const staff = (await call<{ people: { id: string; allowances: unknown[] }[] }>(owner, '/owner/staff')).data.people;
    expect(staff.find((p) => p.id === asha)!.allowances).toEqual([{ name: 'Travel', amountMinor: 100_000 }, { name: 'Food', amountMinor: 50_000 }]);
    expect(staff.find((p) => p.id === ravi)!.allowances).toEqual([]);
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.add', detail: 'Asha Rao (allowances: Travel ₹1,000, Food ₹500)' } })).not.toBeNull();
  }, 30_000); // two sign-ups and two staff (bcrypt), while the other API suites run in parallel

  it('a bad allowance list is refused with a plain reason, and nothing is stored', async () => {
    const bad = async (allowances: unknown) => call<{ error: string }>(owner, `/owner/staff/${ravi}`, { allowances }, 'PATCH');
    expect((await bad([{ name: '', rupees: 500 }])).data.error).toBe('Give each allowance a name.');
    expect((await bad([{ name: 'Food', rupees: 0 }])).data.error).toBe('An allowance must be at least ₹1.');
    expect((await bad([{ name: 'Food', rupees: 99.5 }])).data.error).toBe('Enter each allowance in whole rupees.');
    expect((await bad([{ name: 'Food', rupees: null }])).status).toBe(400);
    expect((await bad([{ name: 'Food', rupees: 100 }, { name: 'food', rupees: 200 }])).data.error).toBe('Two allowances have the same name.');
    expect((await bad(Array.from({ length: 7 }, (_, i) => ({ name: `A${i}`, rupees: 100 })))).data.error).toBe('At most 6 allowances per person.');
    expect((await bad({ name: 'Food', rupees: 100 })).status).toBe(400);
    // Another business and staff can't set them.
    expect((await call(other, `/owner/staff/${ravi}`, { allowances: [{ name: 'Food', rupees: 100 }] }, 'PATCH')).status).toBe(404);
    expect((await call(ashaJar, `/owner/staff/${ravi}`, { allowances: [{ name: 'Food', rupees: 100 }] }, 'PATCH')).status).toBe(403);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ravi } })).allowances).toEqual([]);
  });

  it('each salary pays the allowances on top; a month with an absent day pays its share', async () => {
    expect(await row(asha)).toMatchObject({ allowanceMinor: 150_000, allowanceLines: [{ name: 'Travel', amountMinor: 100_000 }, { name: 'Food', amountMinor: 50_000 }], netMinor: 1_550_000 });
    expect(await row(ravi)).toMatchObject({ allowanceMinor: 0, allowanceLines: [], netMinor: 1_200_000 });

    // Ravi gets travel, then is marked absent one day: the travel share drops with the salary.
    expect((await call(owner, `/owner/staff/${ravi}`, { allowances: [{ name: 'Travel', rupees: 2600 }] }, 'PATCH')).status).toBe(200);
    expect((await call(owner, '/owner/marks', { userId: ravi, date: work[2], status: 'Absent' })).status).toBeLessThan(300);
    const r = await row(ravi);
    const share = Math.round((260_000 * (work.length - 1)) / work.length);
    expect(r.allowanceMinor).toBe(share);
    expect(r.netMinor).toBe(1_200_000 - Math.round(1_200_000 / work.length) + share);
    // Saving the same list again isn't written to the audit log as a change.
    expect((await call(owner, `/owner/staff/${ravi}`, { name: 'Ravi Kumar', allowances: [{ name: 'Travel', rupees: 2600 }] }, 'PATCH')).status).toBe(200);
    const edits = (await prisma.auditEvent.findMany({ where: { businessId, action: 'staff.edit' }, orderBy: { createdAt: 'asc' } })).map((e) => e.detail);
    expect(edits).toEqual(['Ravi Kumar (allowances: Travel ₹2,600)', 'Ravi Kumar']);
  });

  it('saving the payslip fixes the allowances: a later change leaves it as it was', async () => {
    const r = await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [asha] });
    expect(r.data.released).toBe(1);
    const slip = await prisma.payslip.findUniqueOrThrow({ where: { userId_month: { userId: asha, month: lastMonth } } });
    expect(slip).toMatchObject({ allowanceMinor: 150_000, netMinor: 1_550_000, allowanceLines: [{ name: 'Travel', amountMinor: 100_000 }, { name: 'Food', amountMinor: 50_000 }] });
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'payslip.release', detail: { contains: '(allowances ₹1,500)' } } })).not.toBeNull();

    // Removing Food afterwards: the saved payslip keeps it, and the change is audited.
    expect((await call(owner, `/owner/staff/${asha}`, { allowances: [{ name: 'Travel', rupees: 1000 }] }, 'PATCH')).status).toBe(200);
    expect(await row(asha)).toMatchObject({ released: true, allowanceMinor: 150_000, allowanceLines: [{ name: 'Travel', amountMinor: 100_000 }, { name: 'Food', amountMinor: 50_000 }], netMinor: 1_550_000 });
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.edit', detail: 'Asha Rao (allowances: Travel ₹1,000)' } })).not.toBeNull();
    // Taking all allowances away is a change too.
    expect((await call(owner, `/owner/staff/${asha}`, { allowances: [] }, 'PATCH')).status).toBe(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: asha } })).allowances).toEqual([]);
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.edit', detail: 'Asha Rao (allowances: none)' } })).not.toBeNull();
    expect((await call(owner, `/owner/staff/${asha}`, { allowances: [{ name: 'Travel', rupees: 1000 }] }, 'PATCH')).status).toBe(200);

    // The PDF opens; Asha sees her allowance and the payslip's allowance total.
    const pdf = await fetch(`${base}/api/owner/payslips/${slip.id}.pdf`, { headers: { cookie: owner.cookie } });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toMatch(/pdf/);
    const me = (await call<{ allowances: unknown[]; payslips: { id: string; allowanceMinor: number }[] }>(ashaJar, '/me/pay')).data;
    expect(me.allowances).toEqual([{ name: 'Travel', amountMinor: 100_000 }]);
    expect(me.payslips).toEqual([expect.objectContaining({ id: slip.id, allowanceMinor: 150_000 })]);
  });

  it('Excel: the Staff sheet lists each person’s allowances, and the Payslips sheet the amount paid', async () => {
    const xlsx = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as ArrayBuffer);
    const sheetRows = (name: string) => wb.getWorksheet(name)!.getSheetValues().slice(1).map((r) => (r as unknown[]).slice(1));
    const [staffHead, ...staff] = sheetRows('Staff');
    expect(staffHead.slice(10, 12)).toEqual(['Allowances a month (Rs)', 'Allowances']);
    expect(staff.find((r) => r[0] === 'Ravi Kumar')!.slice(10, 12)).toEqual([2600, 'Travel 2600']);
    expect(staff.find((r) => r[0] === 'Asha Rao')!.slice(10, 12)).toEqual([1000, 'Travel 1000']);
    const [slipHead, ...slips] = sheetRows('Payslips');
    expect(slipHead[17]).toBe('Allowances (Rs)');
    expect(slips.find((r) => r[1] === 'Asha Rao')![17]).toBe(1500);
  });
});
