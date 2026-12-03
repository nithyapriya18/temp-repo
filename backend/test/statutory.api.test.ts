// End-to-end API test for PF and ESI (switches in Settings, a person can be left out, taken from salary, fixed on
// the saved payslip, shown in Excel), against a throwaway Postgres made just for this run (its own temp folder and
// port; never the dev database).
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
const PORT = 45300 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-statutory-test-'));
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

type Row = { userId: string; netMinor: number; grossMinor: number; unpaidDeductionMinor: number; professionalTaxMinor: number; pfMinor: number; esiMinor: number; pfEmployerMinor: number; esiEmployerMinor: number; released: boolean; payslipId: string | null };

describe('PF and ESI, end to end', () => {
  const owner: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  const ashaJar: Jar = { cookie: '' };
  let asha = ''; // ₹14,000: PF and ESI
  let priya = ''; // ₹26,000: PF at the cap, above the ESI limit
  let kiran = ''; // ₹11,000: left out of PF
  let businessId = '';
  let lastMonth = '';

  const rows = async () => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${lastMonth}`)).data.rows;
  const row = async (id: string) => (await rows()).find((r) => r.userId === id)!;

  it('setup: an owner with three staff present every working day last month; PF and ESI start off', async () => {
    lastMonth = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    const work = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Statutory Stores', name: 'Sita Owner', mobile: '9655555551', password: 'owner-pass-1' })).status).toBe(201);
    expect((await call(other, '/auth/signup', { businessName: 'Other Stores', name: 'Omar Other', mobile: '9655555552', password: 'other-pass-1' })).status).toBe(201);
    for (const [name, mobile, salary] of [['Asha Rao', '9688888881', 14000], ['Priya Nair', '9688888882', 26000], ['Kiran Desai', '9688888883', 11000]] as const) {
      const r = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name, mobile, monthlySalaryRupees: salary, joiningDate: '2026-01-01' });
      expect(r.status).toBe(201);
      if (name === 'Asha Rao') {
        asha = r.data.id;
        await call(ashaJar, '/auth/login', { mobile, password: r.data.tempPassword });
        expect((await call(ashaJar, '/auth/password', { password: 'asha-pass-1' })).status).toBe(200);
      }
      if (name === 'Priya Nair') priya = r.data.id;
      if (name === 'Kiran Desai') kiran = r.data.id;
    }
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: asha } })).businessId;
    await prisma.punch.createMany({ data: work.flatMap((date) => [asha, priya, kiran].flatMap((userId) => [
      { businessId, userId, date, kind: 'In', time: '09:20', distanceMeters: 5 }, { businessId, userId, date, kind: 'Out', time: '18:20', distanceMeters: 5 }])) });
    expect((await call(owner, '/auth/me')).data.business).toMatchObject({ pfEnabled: false, esiEnabled: false });
    const staff = await call<{ pfEnabled: boolean; esiEnabled: boolean; people: { id: string; noPf: boolean; noEsi: boolean }[] }>(owner, '/owner/staff');
    expect(staff.data).toMatchObject({ pfEnabled: false, esiEnabled: false });
    expect(staff.data.people.every((p) => !p.noPf && !p.noEsi)).toBe(true);
    for (const r of await rows()) expect(r).toMatchObject({ pfMinor: 0, esiMinor: 0, pfEmployerMinor: 0, esiEmployerMinor: 0 });
    expect((await row(asha)).netMinor).toBe(1_400_000);
  }, 30_000); // two sign-ups and three staff (bcrypt), while the other API suites run in parallel

  it('staff and other businesses can’t switch PF on, and a bad value is refused', async () => {
    expect((await call(ashaJar, '/owner/business', { pfEnabled: true }, 'PATCH')).status).toBe(403);
    expect((await call(owner, '/owner/business', { pfEnabled: 'yes' }, 'PATCH')).status).toBe(400);
    expect((await call(other, `/owner/staff/${asha}`, { noPf: true }, 'PATCH')).status).toBe(404);
    expect(await prisma.business.findUniqueOrThrow({ where: { id: businessId } })).toMatchObject({ pfEnabled: false, esiEnabled: false });
    expect(await prisma.user.findUniqueOrThrow({ where: { id: asha } })).toMatchObject({ noPf: false });
  });

  it('the owner switches both on and leaves Kiran out of PF: each salary takes the right amounts', async () => {
    expect((await call(owner, '/owner/business', { pfEnabled: true, esiEnabled: true }, 'PATCH')).status).toBe(200);
    expect((await call(owner, `/owner/staff/${kiran}`, { noPf: true }, 'PATCH')).status).toBe(200);
    expect((await call(owner, '/auth/me')).data.business).toMatchObject({ pfEnabled: true, esiEnabled: true });
    expect((await call<{ people: { id: string; noPf: boolean }[] }>(owner, '/owner/staff')).data.people.find((p) => p.id === kiran)).toMatchObject({ noPf: true, noEsi: false });

    // Asha ₹14,000: PF 12% = ₹1,680; ESI 0.75% = ₹105; employer ₹1,680 + ₹455.
    expect(await row(asha)).toMatchObject({ grossMinor: 1_400_000, pfMinor: 168_000, esiMinor: 10_500, pfEmployerMinor: 168_000, esiEmployerMinor: 45_500, netMinor: 1_400_000 - 168_000 - 10_500 });
    // Priya ₹26,000: PF capped at ₹1,800, no ESI, PT ₹200 (₹300 in February).
    const p = await row(priya);
    expect(p).toMatchObject({ pfMinor: 180_000, esiMinor: 0, esiEmployerMinor: 0 });
    expect(p.netMinor).toBe(2_600_000 - 180_000 - p.professionalTaxMinor);
    // Kiran ₹11,000: no PF, ESI ₹82.50 rounded up to ₹83.
    expect(await row(kiran)).toMatchObject({ pfMinor: 0, pfEmployerMinor: 0, esiMinor: 8_300, esiEmployerMinor: 35_800, netMinor: 1_100_000 - 8_300 });

    const audit = (await prisma.auditEvent.findMany({ where: { businessId, action: { in: ['settings', 'staff.edit'] } }, orderBy: { createdAt: 'asc' } })).map((e) => `${e.action}: ${e.detail}`);
    expect(audit).toEqual(['settings: PF on, ESI on', 'staff.edit: Kiran Desai (PF off)']);
  });

  it('saving the payslip fixes PF and ESI: switching off afterwards changes nothing on it', async () => {
    const r = await call<{ released: number }>(owner, '/owner/salaries/release', { month: lastMonth, userIds: [asha] });
    expect(r.data.released).toBe(1);
    const slip = await prisma.payslip.findUniqueOrThrow({ where: { userId_month: { userId: asha, month: lastMonth } } });
    expect(slip).toMatchObject({ pfMinor: 168_000, esiMinor: 10_500, pfEmployerMinor: 168_000, esiEmployerMinor: 45_500, netMinor: 1_221_500 });
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'payslip.release', detail: { contains: '(PF ₹1,680) (ESI ₹105)' } } })).not.toBeNull();

    expect((await call(owner, '/owner/business', { pfEnabled: false }, 'PATCH')).status).toBe(200);
    expect(await row(asha)).toMatchObject({ released: true, pfMinor: 168_000, netMinor: 1_221_500 });
    // Unsaved salaries follow the switch at once.
    expect(await row(priya)).toMatchObject({ pfMinor: 0, pfEmployerMinor: 0 });
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'settings', detail: 'PF off' } })).not.toBeNull();

    // The PDF opens for the owner and for Asha herself.
    const pdf = await fetch(`${base}/api/owner/payslips/${slip.id}.pdf`, { headers: { cookie: owner.cookie } });
    expect(pdf.status).toBe(200);
    expect(pdf.headers.get('content-type')).toMatch(/pdf/);
    expect((await call<{ payslips: { id: string; netMinor: number }[] }>(ashaJar, '/me/pay')).data.payslips).toEqual([expect.objectContaining({ id: slip.id, netMinor: 1_221_500 })]);
  });

  it('Excel: the Staff sheet says who pays PF / ESI, and the Payslips sheet has the four amounts', async () => {
    const xlsx = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as ArrayBuffer);
    const sheetRows = (name: string) => wb.getWorksheet(name)!.getSheetValues().slice(1).map((r) => (r as unknown[]).slice(1));
    const [staffHead, ...staff] = sheetRows('Staff');
    const pfCols = (r: unknown[]) => r.slice(8, 10);
    expect(pfCols(staffHead)).toEqual(['PF', 'ESI']);
    // PF is switched off again by now; ESI is on, and nobody is left out of it.
    expect(pfCols(staff.find((r) => r[0] === 'Kiran Desai')!)).toEqual(['No', 'Yes']);
    expect(pfCols(staff.find((r) => r[0] === 'Asha Rao')!)).toEqual(['No', 'Yes']);
    expect(pfCols(staff.find((r) => r[0] === 'Sita Owner')!)).toEqual(['', '']);
    const [slipHead, ...slips] = sheetRows('Payslips');
    expect(slipHead.slice(13, 17)).toEqual(['PF (Rs)', 'ESI (Rs)', 'Employer PF (Rs)', 'Employer ESI (Rs)']);
    expect(slips.find((r) => r[1] === 'Asha Rao')!.slice(13, 17)).toEqual([1680, 105, 1680, 455]);
  });
});
