// Staff profiles and papers on the demo shop: the owner keeps bank and emergency details and copies of each
// person's papers; the person sees their own and can add or remove what they added; a manager sees none of it.
// Runs on a throwaway Postgres (never the dev database).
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
const PORT = 45490 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-documents-test-'));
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
const file = (jar: Jar, path: string) => fetch(`${base}/api${path}`, { headers: { cookie: jar.cookie } });

const PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2, 3]).toString('base64')}`;
const PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n% a scanned PAN card (test)\n').toString('base64')}`;

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('rollcall_documents_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_documents_test`;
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

describe('staff profiles and papers (demo shop)', () => {
  it('the owner’s staff list carries each person’s details and how many papers are on file', async () => {
    const owner = await login('9000000001');
    const { data } = await call(owner, '/owner/staff');
    const ravi = data.people.find((p: any) => p.name === 'Ravi Kumar');
    expect(ravi).toMatchObject({ documents: 2, bankIfsc: expect.stringMatching(/^[A-Z]{4}0[A-Z0-9]{6}$/), emergencyMobile: expect.stringMatching(/^\d{10}$/) });
    expect(ravi.bankAccount).toMatch(/^\d{9,18}$/);
    // Kiran's bank details are missing in the demo, so the owner can see a gap to fill.
    expect(data.people.find((p: any) => p.name === 'Kiran Desai')).toMatchObject({ documents: 0, bankAccount: null, bankIfsc: null });
  });

  it('the owner opens Ravi’s papers: the PDF downloads with a sandbox, the photo opens', async () => {
    const owner = await login('9000000001');
    const ravi = await person('Ravi Kumar');
    const { status, data } = await call(owner, `/owner/staff/${ravi.id}/documents`);
    expect(status).toBe(200);
    expect(data.kinds.map((k: any) => k.id)).toEqual(['Aadhaar', 'PAN', 'Bank', 'Photo', 'Letter', 'Other']);
    expect(data.documents.map((d: any) => [d.kind, d.addedBy, d.pdf])).toEqual(expect.arrayContaining([['Letter', 'Owner', true], ['Bank', 'Staff', false]]));
    const letter = data.documents.find((d: any) => d.kind === 'Letter');
    const res = await file(owner, `/owner/documents/${letter.id}/file`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="letter\.pdf"/);
    expect(res.headers.get('content-security-policy')).toMatch(/^sandbox/);
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const photo = data.documents.find((d: any) => d.kind === 'Bank');
    const img = await file(owner, `/owner/documents/${photo.id}/file`);
    expect(img.headers.get('content-type')).toBe('image/png');
    expect(img.headers.get('content-disposition')).toMatch(/^inline/);
  });

  it('the owner adds a PAN card for Ravi; files that aren’t a photo or PDF are turned away', async () => {
    const owner = await login('9000000001');
    const ravi = await person('Ravi Kumar');
    const add = await call(owner, `/owner/staff/${ravi.id}/documents`, { kind: 'PAN', label: 'PAN card', file: PDF });
    expect(add.status).toBe(201);
    const html = `data:image/png;base64,${Buffer.from('<html><script>alert(1)</script></html>').toString('base64')}`;
    expect(await call(owner, `/owner/staff/${ravi.id}/documents`, { kind: 'PAN', file: html })).toMatchObject({ status: 400, data: { error: 'Send a photo (JPEG, PNG or WebP) or a PDF.' } });
    expect((await call(owner, `/owner/staff/${ravi.id}/documents`, { kind: 'Passport', file: PNG })).status).toBe(400);
    // A big scan (about 1.55 MB) gets through the body limit and is turned away with a plain reason.
    const big = `data:application/pdf;base64,${Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(1_550_000)]).toString('base64')}`;
    expect(await call(owner, `/owner/staff/${ravi.id}/documents`, { kind: 'Other', file: big })).toMatchObject({ status: 400, data: { error: expect.stringContaining('too large') } });
    const events = await prisma.auditEvent.findMany({ where: { action: 'document.add', detail: { startsWith: 'Ravi Kumar: PAN card' } } });
    expect(events).toHaveLength(1);
    expect(events[0].detail).toBe('Ravi Kumar: PAN card (PAN card), PDF');
  });

  it('the owner saves Ravi’s new bank account; the log shows only the last 4 digits', async () => {
    const owner = await login('9000000001');
    const ravi = await person('Ravi Kumar');
    expect(await call(owner, `/owner/staff/${ravi.id}`, { bankIfsc: 'SBIN1234567' }, 'PATCH')).toMatchObject({ status: 400, data: { error: expect.stringContaining('IFSC') } });
    expect(await call(owner, `/owner/staff/${ravi.id}`, { bankAccount: '1234' }, 'PATCH')).toMatchObject({ status: 400, data: { error: 'A bank account number is 9 to 18 digits.' } });
    expect((await call(owner, `/owner/staff/${ravi.id}`, { bankAccount: '3210 9876 5432', bankIfsc: 'sbin0040411', emergencyName: 'Lakshmi (mother)' }, 'PATCH')).status).toBe(200);
    const after = await person('Ravi Kumar');
    expect(after).toMatchObject({ bankAccount: '321098765432', bankIfsc: 'SBIN0040411', emergencyName: 'Lakshmi (mother)' });
    const ev = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'staff.edit', detail: { startsWith: 'Ravi Kumar' } }, orderBy: { createdAt: 'desc' } });
    expect(ev.detail).toBe('Ravi Kumar (bank → ••••5432 SBIN0040411) (details)');
    expect(ev.detail).not.toContain('321098765432');
    // A save that doesn't touch the bank says nothing about it.
    expect((await call(owner, `/owner/staff/${ravi.id}`, { designation: 'Senior sales' }, 'PATCH')).status).toBe(200);
    const plain = await prisma.auditEvent.findFirstOrThrow({ where: { action: 'staff.edit', detail: { startsWith: 'Ravi Kumar' } }, orderBy: { createdAt: 'desc' } });
    expect(plain.detail).toBe('Ravi Kumar');
  });

  it('Ravi sees his own details and papers, adds one, and removes only what he added', async () => {
    const ravi = await login('9000000003');
    const mine = await call(ravi, '/me/documents');
    expect(mine.status).toBe(200);
    expect(mine.data.details).toMatchObject({ bankAccount: '321098765432', bankIfsc: 'SBIN0040411', emergencyName: 'Lakshmi (mother)' });
    expect(mine.data.documents).toHaveLength(3);
    const letter = mine.data.documents.find((d: any) => d.kind === 'Letter');
    const passbook = mine.data.documents.find((d: any) => d.kind === 'Bank');
    expect(letter).toMatchObject({ addedBy: 'Owner', mine: false });
    expect(passbook).toMatchObject({ addedBy: 'Staff', mine: true });
    expect((await file(ravi, `/me/documents/${letter.id}/file`)).status).toBe(200);
    // The owner's letter stays; the answer carries a code so it shows in his language.
    expect(await call(ravi, `/me/documents/${letter.id}`, undefined, 'DELETE')).toMatchObject({ status: 403, data: { code: 'docNotYours' } });
    expect((await call(ravi, `/me/documents/${passbook.id}`, undefined, 'DELETE')).status).toBe(200);
    expect(await call(ravi, `/me/documents/${passbook.id}`, undefined, 'DELETE')).toMatchObject({ status: 404, data: { code: 'docGone' } });
    expect(await call(ravi, '/me/documents', { kind: 'Aadhaar', file: 'data:image/png;base64,PGh0bWw+' })).toMatchObject({ status: 400, data: { code: 'docType' } });
    expect((await call(ravi, '/me/documents', { kind: 'Aadhaar', label: 'Front side', file: PNG })).status).toBe(201);
    const again = await call(ravi, '/me/documents');
    expect(again.data.documents.map((d: any) => d.kind).sort()).toEqual(['Aadhaar', 'Letter', 'PAN']);
    // The owner sees what Ravi added.
    const owner = await login('9000000001');
    const r = await person('Ravi Kumar');
    expect((await call(owner, `/owner/staff/${r.id}/documents`)).data.documents.find((d: any) => d.kind === 'Aadhaar')).toMatchObject({ addedBy: 'Staff', label: 'Front side' });
  });

  it('nobody opens anyone else’s papers: another staff member, the manager, or another business', async () => {
    const r = await person('Ravi Kumar');
    const doc = await prisma.staffDocument.findFirstOrThrow({ where: { userId: r.id, kind: 'Letter' } });
    const meena = await login('9000000007');
    expect((await file(meena, `/me/documents/${doc.id}/file`)).status).toBe(404);
    expect((await call(meena, `/me/documents/${doc.id}`, undefined, 'DELETE')).status).toBe(404);
    expect((await call(meena, '/me/documents')).data.documents).toHaveLength(0);
    // Priya is a manager: the team's day, never ID or bank papers, and her staff list has no bank details.
    const priya = await login('9000000005');
    expect((await call(priya, `/owner/staff/${r.id}/documents`)).status).toBe(403);
    expect((await file(priya, `/owner/documents/${doc.id}/file`)).status).toBe(403);
    expect((await call(priya, `/owner/documents/${doc.id}`, undefined, 'DELETE')).status).toBe(403);
    expect((await call(priya, `/owner/staff/${r.id}/documents`, { kind: 'Other', file: PNG })).status).toBe(403);
    for (const p of (await call(priya, '/owner/staff')).data.people) for (const k of ['bankAccount', 'bankIfsc', 'address', 'emergencyMobile', 'documents']) expect(p, k).not.toHaveProperty(k);
    // Another shop's owner.
    const other = { cookie: '' };
    expect((await call(other, '/auth/signup', { businessName: 'Other Shop', name: 'Other Owner', mobile: '9811111111', password: 'other-pass-123' })).status).toBe(201);
    expect((await file(other, `/owner/documents/${doc.id}/file`)).status).toBe(404);
    expect((await call(other, `/owner/documents/${doc.id}`, undefined, 'DELETE')).status).toBe(404);
    expect((await call(other, `/owner/staff/${r.id}/documents`)).status).toBe(404);
    expect((await call(other, `/owner/staff/${r.id}/documents`, { kind: 'Other', file: PNG })).status).toBe(404);
    expect(await prisma.staffDocument.count({ where: { id: doc.id } })).toBe(1);
  });

  it('a person can have at most 12 papers', async () => {
    const owner = await login('9000000001');
    const arjun = await person('Arjun Gowda');
    for (let i = 0; i < 12; i++) expect((await call(owner, `/owner/staff/${arjun.id}/documents`, { kind: 'Other', label: `Page ${i + 1}`, file: PNG })).status).toBe(201);
    expect(await call(owner, `/owner/staff/${arjun.id}/documents`, { kind: 'Other', file: PNG })).toMatchObject({ status: 409, data: { error: 'You can keep at most 12 papers. Remove an old one first.' } });
    const one = await prisma.staffDocument.findFirstOrThrow({ where: { userId: arjun.id } });
    expect((await call(owner, `/owner/documents/${one.id}`, undefined, 'DELETE')).status).toBe(200);
    expect(await prisma.auditEvent.count({ where: { action: 'document.remove', detail: { startsWith: 'Arjun Gowda: Other' } } })).toBe(1);
    expect((await call(owner, `/owner/staff/${arjun.id}/documents`, { kind: 'Other', file: PNG })).status).toBe(201);
  }, 60_000);

  it('the Excel export lists each person’s details and papers', async () => {
    const owner = await login('9000000001');
    const xlsx = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as ArrayBuffer);
    const staff = wb.getWorksheet('Staff')!;
    const head = (staff.getRow(1).values as unknown[]).slice(1);
    expect(head.slice(12)).toEqual(['Paid by', 'Bank account', 'IFSC', 'Emergency contact', 'Emergency mobile', 'Address', 'Papers on file', 'Left on']);
    const raviRow = staff.getRows(2, staff.rowCount - 1)!.find((r) => r.getCell(1).value === 'Ravi Kumar')!;
    expect(raviRow.getCell(14).value).toBe('321098765432');
    expect(raviRow.getCell(15).value).toBe('SBIN0040411');
    expect(raviRow.getCell(19).value).toBe(3);
    const papers = wb.getWorksheet('Staff papers')!;
    const rows = papers.getRows(2, papers.rowCount - 1)!.map((r) => (r.values as unknown[]).slice(1));
    expect(rows).toEqual(expect.arrayContaining([expect.arrayContaining(['Ravi Kumar', 'Offer or joining letter', 'Offer letter (demo)', 'PDF', 'Demo Owner'])]));
    expect(rows.filter((r) => r[0] === 'Arjun Gowda')).toHaveLength(12);
  });
});
