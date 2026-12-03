// End-to-end API test for Roll Call's billing page, against a throwaway Postgres made just for this run
// (its own temp folder and port; never the dev database on :54341).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Its own port range (advances 5439x, leaves 5438x, claims 5437x), since test files run side by side.
const PORT = 54360 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-billing-test-'));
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
const raw = (jar: Jar, path: string) => fetch(`${base}/api${path}`, { headers: { cookie: jar.cookie } });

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

type Inv = { id: string; number: string; month: string; staffCount: number; totalMinor: number; minimumApplied: boolean; status: string; issuedOn: string; dueOn: string; paidOn: string | null; paidMethod: string | null; placeholderPrice: boolean };
type Billing = { plan: { perStaffMinor: number; minimumMinor: number; placeholderPrice: boolean; gst: boolean }; details: { name: string; gstin: string | null; address: string | null };
  thisMonth: { month: string; free: boolean; staffSoFar: number; estimateMinor: number; billOn: string }; freeUntil: string; invoices: Inv[]; dueMinor: number };

describe('Roll Call billing, end to end', () => {
  const owner: Jar = { cookie: '' };
  const staffJar: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  let businessId = '';
  let thisMonth = '';
  let lastMonth = '';
  let monthBefore = '';
  let inv: Inv;
  const billing = () => call<Billing>(owner, '/owner/billing');

  it('a new business is in its free month and has no invoices', async () => {
    thisMonth = rules.todayIst().slice(0, 7);
    lastMonth = rules.nextMonth(thisMonth, -1);
    monthBefore = rules.nextMonth(thisMonth, -2);
    expect((await call(owner, '/auth/signup', { businessName: 'Bill Stores', name: 'Asha Owner', mobile: '9711111111', password: 'owner-pass-1' })).status).toBe(201);
    const b = await billing();
    expect(b.status).toBe(200);
    expect(b.data.invoices).toEqual([]);
    expect(b.data.thisMonth).toMatchObject({ month: thisMonth, free: true, staffSoFar: 0 });
    expect(b.data.freeUntil).toBe(thisMonth);
    expect(b.data.plan).toMatchObject({ perStaffMinor: 4900, minimumMinor: 29900, placeholderPrice: true, gst: false });
    expect(b.data.details.name).toBe('Bill Stores');
  });

  it('after signing up three months ago, only finished months with staff tracked are billed: one invoice, at the minimum', async () => {
    const u = await prisma.user.findFirstOrThrow({ where: { mobile: '9711111111' } });
    businessId = u.businessId;
    await prisma.business.update({ where: { id: businessId }, data: { createdAt: new Date(`${rules.nextMonth(thisMonth, -3)}-15T06:00:00Z`) } });
    const ids: string[] = [];
    for (const [name, mobile] of [['Ravi Kumar', '9722222222'], ['Meena Pillai', '9733333333'], ['Imran Shaikh', '9744444444'], ['Left Early', '9755555555']]) {
      const r = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name, mobile, monthlySalaryRupees: 12000, joiningDate: '2026-01-01' });
      ids.push(r.data.id);
      if (mobile === '9722222222') { await call(staffJar, '/auth/login', { mobile, password: r.data.tempPassword }); await call(staffJar, '/auth/password', { password: 'ravi-pass-11' }); }
    }
    // Last month: two people marked, one only punched in, one with nothing at all. The owner's own marks don't count.
    await prisma.dayMark.createMany({ data: [
      { businessId, userId: ids[0], date: `${lastMonth}-03`, status: 'Present', byUserId: u.id },
      { businessId, userId: ids[0], date: `${lastMonth}-04`, status: 'Present', byUserId: u.id },
      { businessId, userId: ids[1], date: `${lastMonth}-05`, status: 'Leave', byUserId: u.id },
      { businessId, userId: u.id, date: `${lastMonth}-05`, status: 'Present', byUserId: u.id },
    ] });
    await prisma.punch.create({ data: { businessId, userId: ids[2], date: `${lastMonth}-06`, kind: 'In', time: '09:20' } });
    // This month so far: one person.
    await prisma.punch.create({ data: { businessId, userId: ids[0], date: `${thisMonth}-01`, kind: 'In', time: '09:20' } });

    const b = (await billing()).data;
    expect(b.invoices).toHaveLength(1); // the month before last had nobody tracked, so no bill; this month isn't over
    inv = b.invoices[0];
    expect(inv).toMatchObject({ month: lastMonth, staffCount: 3, minimumApplied: true, totalMinor: 29900, status: rules.todayIst() > inv.dueOn ? 'Overdue' : 'Due', placeholderPrice: true });
    expect(inv.issuedOn).toBe(`${thisMonth}-01`);
    expect(inv.dueOn).toBe(rules.addDays(`${thisMonth}-01`, 15));
    expect(inv.number).toMatch(/^RC-\d{4}-\d{5}$/);
    expect(b.dueMinor).toBe(29900);
    expect(b.thisMonth).toMatchObject({ free: false, staffSoFar: 1, estimateMinor: 29900, billOn: `${rules.nextMonth(thisMonth)}-01` });
    expect(b.invoices.some((i) => i.month === monthBefore)).toBe(false);
  });

  it('opening the page again, or twice at once, never makes a second invoice for the month', async () => {
    await Promise.all([billing(), billing(), billing()]);
    expect(await prisma.invoice.count({ where: { businessId } })).toBe(1);
  });

  it('a second business gets the next invoice number; neither can see the other’s invoices', async () => {
    await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Other Owner', mobile: '9766666666', password: 'other-pass-1' });
    const o = await prisma.user.findFirstOrThrow({ where: { mobile: '9766666666' } });
    await prisma.business.update({ where: { id: o.businessId }, data: { createdAt: new Date(`${rules.nextMonth(thisMonth, -2)}-02T06:00:00Z`) } });
    const s = await call<{ id: string }>(other, '/owner/staff', { name: 'Other Staff', mobile: '9777777777', monthlySalaryRupees: 10000, joiningDate: '2026-01-01' });
    await prisma.dayMark.create({ data: { businessId: o.businessId, userId: s.data.id, date: `${lastMonth}-10`, status: 'Present', byUserId: o.id } });
    const theirs = (await call<Billing>(other, '/owner/billing')).data.invoices;
    expect(theirs).toHaveLength(1);
    expect(Number(theirs[0].number.slice(-5))).toBe(Number(inv.number.slice(-5)) + 1);
    expect(theirs.map((i) => i.id)).not.toContain(inv.id);
    expect((await call(other, `/owner/billing/invoices/${inv.id}/paid`, { paidOn: rules.todayIst(), method: 'UPI' })).status).toBe(404);
    expect((await raw(other, `/owner/billing/invoices/${inv.id}.pdf`)).status).toBe(404);
    expect((await call(staffJar, '/owner/billing')).status).toBe(403);
  });

  it('billing details: a wrong GSTIN is refused; a right one goes on unpaid invoices', async () => {
    expect((await call(owner, '/owner/billing/details', { name: 'Bill Stores Pvt Ltd', gstin: '29ABCDE1234F1Z5' }, 'PATCH')).data.error).toMatch(/GSTIN/);
    expect((await call(owner, '/owner/billing/details', { name: 'B' }, 'PATCH')).status).toBe(400);
    expect((await call(owner, '/owner/billing/details', { name: 'Bill Stores Pvt Ltd', gstin: '29abcde1234f1zw', address: '2 Main Road, Mysuru' }, 'PATCH')).status).toBe(200);
    const row = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(row).toMatchObject({ buyerName: 'Bill Stores Pvt Ltd', buyerGstin: '29ABCDE1234F1ZW', buyerAddress: '2 Main Road, Mysuru' });
    expect((await billing()).data.details).toEqual({ name: 'Bill Stores Pvt Ltd', gstin: '29ABCDE1234F1ZW', address: '2 Main Road, Mysuru' });
  });

  it('the invoice PDF opens for the owner', async () => {
    const r = await raw(owner, `/owner/billing/invoices/${inv.id}.pdf`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await r.arrayBuffer()).subarray(0, 4).toString()).toBe('%PDF');
  });

  it('mark as paid: checks the date and method, works once, and can be undone', async () => {
    const today = rules.todayIst();
    const pay = (body: Record<string, unknown>) => call(owner, `/owner/billing/invoices/${inv.id}/paid`, { paidOn: today, method: 'UPI', reference: 'UPI 4410 2231', ...body });
    expect((await pay({ paidOn: rules.addDays(today, 1) })).status).toBe(400);
    expect((await pay({ paidOn: `${monthBefore}-28` })).status).toBe(400);
    expect((await pay({ paidOn: '2026-02-30' })).status).toBe(400);
    expect((await pay({ method: 'Bitcoin' })).status).toBe(400);
    expect((await pay({})).status).toBe(200);
    expect((await pay({})).status).toBe(409);
    let b = (await billing()).data;
    expect(b.invoices[0]).toMatchObject({ status: 'Paid', paidOn: today, paidMethod: 'UPI' });
    expect(b.dueMinor).toBe(0);
    // The paid invoice keeps the details it was paid with.
    await call(owner, '/owner/billing/details', { name: 'Renamed Later' }, 'PATCH');
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } })).buyerName).toBe('Bill Stores Pvt Ltd');
    // The receipt PDF.
    expect((await raw(owner, `/owner/billing/invoices/${inv.id}.pdf`)).status).toBe(200);
    // Undo, once.
    expect((await call(owner, `/owner/billing/invoices/${inv.id}/unpaid`, {})).status).toBe(200);
    expect((await call(owner, `/owner/billing/invoices/${inv.id}/unpaid`, {})).status).toBe(409);
    b = (await billing()).data;
    expect(b.invoices[0]).toMatchObject({ status: rules.todayIst() > inv.dueOn ? 'Overdue' : 'Due', paidOn: null, paidMethod: null });
    expect(b.dueMinor).toBe(29900);
    expect((await pay({ method: 'Bank transfer' })).status).toBe(200);
    const actions = (await prisma.auditEvent.findMany({ where: { businessId }, select: { action: true } })).map((a) => a.action);
    expect(actions.filter((a) => a === 'billing.paid')).toHaveLength(2);
    expect(actions).toEqual(expect.arrayContaining(['billing.details', 'billing.unpaid']));
  });

  it('the Excel export has the invoices', async () => {
    const r = await raw(owner, '/owner/export.xlsx');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await r.arrayBuffer()) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet('Roll Call invoices')!;
    expect(ws.rowCount).toBe(2);
    expect(ws.getRow(2).getCell(1).value).toBe(inv.number);
    expect(ws.getRow(2).getCell(10).value).toBe('Paid');
  });
});
