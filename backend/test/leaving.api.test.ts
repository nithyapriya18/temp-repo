// When someone leaves, the owner can remove the papers and personal details Roll Call keeps about them
// (ID copies, bank account, emergency contact, address); attendance and payslips stay. Demo shop, throwaway Postgres.
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayIst } from '../src/lib/rules.js';

// Its own port block (see advances.api.test.ts), since test files run side by side.
const PORT = 45500 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-leaving-test-'));
const pg = new EmbeddedPostgres({ databaseDir: join(dir, 'pg'), user: 'postgres', password: 'postgres', port: PORT, persistent: false, onLog: () => {} });
const backend = fileURLToPath(new URL('..', import.meta.url));

let base = '';
let server: { close: () => void } | undefined;
let prisma: typeof import('../src/lib/db.js').prisma;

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
async function login(mobile: string, password = 'demo-pass-123'): Promise<Jar> {
  const jar = { cookie: '' };
  const r = await call(jar, '/auth/login', { mobile, password });
  expect(r.status, `login ${mobile} → ${r.status} ${JSON.stringify(r.data)} at ${base}`).toBe(200);
  return jar;
}

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('rollcall_leaving_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_leaving_test`;
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  execSync('npx prisma db push --skip-generate', { cwd: backend, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  ({ prisma } = await import('../src/lib/db.js'));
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
const lastEdit = (action: string, name: string) => prisma.auditEvent.findFirstOrThrow({ where: { action, detail: { startsWith: name } }, orderBy: { createdAt: 'desc' } });

describe('removing a leaver’s papers and details', () => {
  it('can’t be done for someone who still works here', async () => {
    const owner = await login('9000000001');
    const ravi = await person('Ravi Kumar');
    expect(await call(owner, `/owner/staff/${ravi.id}/clear-personal`, {})).toMatchObject({ status: 409, data: { error: 'Ravi Kumar still works here. Mark them as left first.' } });
    expect(await prisma.staffDocument.count({ where: { userId: ravi.id } })).toBe(2);
    expect((await person('Ravi Kumar')).bankAccount).not.toBeNull();
  }, 30_000);

  it('Mark as left keeps the day and logs it; the staff list shows what is still kept', async () => {
    const owner = await login('9000000001');
    const ravi = await person('Ravi Kumar');
    expect((await call(owner, `/owner/staff/${ravi.id}`, { active: false }, 'PATCH')).status).toBe(200);
    expect(await person('Ravi Kumar')).toMatchObject({ active: false, leftOn: todayIst() });
    expect((await lastEdit('staff.edit', 'Ravi Kumar')).detail).toBe('Ravi Kumar (marked as left)');
    // Saving the sheet again (still left) doesn't move the day or log it again.
    expect((await call(owner, `/owner/staff/${ravi.id}`, { active: false, designation: 'Sales' }, 'PATCH')).status).toBe(200);
    expect((await lastEdit('staff.edit', 'Ravi Kumar')).detail).toBe('Ravi Kumar');
    const row = (await call(owner, '/owner/staff')).data.people.find((p: any) => p.id === ravi.id);
    expect(row).toMatchObject({ active: false, leftOn: todayIst(), documents: 2 });
    expect(row.bankAccount).toBeTruthy();
    expect(row.address).toBeTruthy();
  }, 30_000);

  it('the manager and another business can’t remove anything', async () => {
    const ravi = await person('Ravi Kumar');
    const priya = await login('9000000005');
    expect((await call(priya, `/owner/staff/${ravi.id}/clear-personal`, {})).status).toBe(403);
    const other = { cookie: '' };
    expect((await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Other Owner', mobile: '9811111112', password: 'other-pass-123' })).status).toBe(201);
    expect((await call(other, `/owner/staff/${ravi.id}/clear-personal`, {})).status).toBe(404);
    expect(await prisma.staffDocument.count({ where: { userId: ravi.id } })).toBe(2);
  }, 30_000);

  it('the owner removes them: papers gone, bank and contact cleared, attendance and payslips kept, logged without the number', async () => {
    const owner = await login('9000000001');
    const ravi = await person('Ravi Kumar');
    const account = ravi.bankAccount!;
    const before = { punches: await prisma.punch.count({ where: { userId: ravi.id } }), payslips: await prisma.payslip.count({ where: { userId: ravi.id } }), marks: await prisma.dayMark.count({ where: { userId: ravi.id } }) };
    expect(before.punches).toBeGreaterThan(0);
    const meena = await person('Meena Pillai');
    const meenaDocs = await prisma.staffDocument.count({ where: { userId: meena.id } });

    expect(await call(owner, `/owner/staff/${ravi.id}/clear-personal`, {})).toMatchObject({ status: 200, data: { removedPapers: 2, clearedBank: true, clearedDetails: true } });
    expect(await prisma.staffDocument.count({ where: { userId: ravi.id } })).toBe(0);
    expect(await person('Ravi Kumar')).toMatchObject({ bankAccount: null, bankIfsc: null, emergencyName: null, emergencyMobile: null, address: null, name: 'Ravi Kumar', active: false, leftOn: todayIst() });
    expect({ punches: await prisma.punch.count({ where: { userId: ravi.id } }), payslips: await prisma.payslip.count({ where: { userId: ravi.id } }), marks: await prisma.dayMark.count({ where: { userId: ravi.id } }) }).toEqual(before);
    // Nobody else's papers are touched.
    expect(await prisma.staffDocument.count({ where: { userId: meena.id } })).toBe(meenaDocs);
    const ev = await lastEdit('staff.clear', 'Ravi Kumar');
    expect(ev.detail).toBe('Ravi Kumar (2 papers removed, bank details cleared, contact and address cleared)');
    expect(ev.detail).not.toContain(account.slice(-4));
    // The list no longer has anything to remind about; doing it again just says nothing was kept.
    const row = (await call(owner, '/owner/staff')).data.people.find((p: any) => p.id === ravi.id);
    expect(row).toMatchObject({ documents: 0, bankAccount: null, address: null });
    expect(await call(owner, `/owner/staff/${ravi.id}/clear-personal`, {})).toMatchObject({ status: 200, data: { removedPapers: 0, clearedBank: false, clearedDetails: false } });
    expect((await lastEdit('staff.clear', 'Ravi Kumar')).detail).toBe('Ravi Kumar (nothing was kept)');
  }, 30_000);

  it('the Excel Staff sheet has the day they left; bringing them back clears it', async () => {
    const owner = await login('9000000001');
    const res = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await res.arrayBuffer()) as any);
    const sheet = wb.getWorksheet('Staff')!;
    expect(sheet.getRow(1).getCell(20).value).toBe('Left on');
    let raviRow = 0;
    sheet.eachRow((r, i) => { if (r.getCell(1).value === 'Ravi Kumar') raviRow = i; });
    expect(sheet.getRow(raviRow).getCell(7).value).toBe('No');
    expect(sheet.getRow(raviRow).getCell(20).value).toBe(todayIst());

    const ravi = await person('Ravi Kumar');
    expect((await call(owner, `/owner/staff/${ravi.id}`, { active: true }, 'PATCH')).status).toBe(200);
    expect(await person('Ravi Kumar')).toMatchObject({ active: true, leftOn: null });
    expect((await lastEdit('staff.edit', 'Ravi Kumar')).detail).toBe('Ravi Kumar (brought back)');
  }, 30_000);
});
