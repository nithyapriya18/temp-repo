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
import { addDays, dayWords, todayIst } from '../src/lib/rules.js';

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

const shiftMonth = (ym: string, n: number) => { const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
type SalaryRow = { userId: string; name: string; leftOn: string | null; released: boolean; workingDays: number; grossMinor: number; netMinor: number };

describe('a leaver’s last salary', () => {
  const thisMonth = todayIst().slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, -1);
  const salaryRows = async (owner: Jar, month: string) => (await call<{ rows: SalaryRow[] }>(owner, `/owner/salaries?month=${month}`)).data.rows;

  it('stays on Salaries for the month they left in, paid only up to that day, and the staff list says it isn’t saved', async () => {
    const owner = await login('9000000001');
    const sunita = await person('Sunita Rao');
    expect((await call(owner, `/owner/staff/${sunita.id}`, { active: false }, 'PATCH')).status).toBe(200);
    // The demo saved the month before last; last month is still open.
    let row = (await call(owner, '/owner/staff')).data.people.find((p: any) => p.id === sunita.id);
    expect(row).toMatchObject({ leftOn: todayIst(), lastSavedMonth: shiftMonth(thisMonth, -2) });
    // Say she really left on the 10th of last month (the owner marked it late).
    const leftOn = `${lastMonth}-10`;
    await prisma.user.update({ where: { id: sunita.id }, data: { leftOn } });

    const rows = await salaryRows(owner, lastMonth);
    const mine = rows.find((r) => r.userId === sunita.id)!;
    expect(mine).toMatchObject({ leftOn, released: false });
    const { monthDays } = await import('../src/lib/service.js');
    const b = await prisma.business.findUniqueOrThrow({ where: { id: sunita.businessId } });
    const days = (await monthDays(b, [sunita], lastMonth)).get(sunita.id)!;
    const onBooks = days.filter((d) => d.date <= leftOn && d.status !== 'Off' && d.status !== 'Holiday' && !(d.dayOff && (d.status === 'Present' || d.status === 'Late'))).length;
    expect(mine.workingDays).toBe(onBooks);
    // Everyone still here is worked out on the whole month.
    expect(mine.workingDays).toBeLessThan(rows.find((r) => r.name === 'Ravi Kumar')!.workingDays);
    // She isn't on this month's Salaries: she left before it began.
    expect((await salaryRows(owner, thisMonth)).some((r) => r.userId === sunita.id)).toBe(false);

    // Saving last month works as for anyone; then the staff list knows her last salary is done.
    expect(await call(owner, '/owner/salaries/release', { month: lastMonth, userIds: [sunita.id] })).toMatchObject({ status: 200, data: { released: 1 } });
    const slip = await prisma.payslip.findFirstOrThrow({ where: { userId: sunita.id, month: lastMonth } });
    expect(slip.workingDays).toBe(onBooks);
    row = (await call(owner, '/owner/staff')).data.people.find((p: any) => p.id === sunita.id);
    expect(row.lastSavedMonth).toBe(lastMonth);
    // Someone still here doesn't carry it.
    expect((await call(owner, '/owner/staff')).data.people.find((p: any) => p.name === 'Ravi Kumar')).not.toHaveProperty('lastSavedMonth');
  }, 30_000);

  it('someone who left this month can be paid off before the month is over; nobody else can', async () => {
    const owner = await login('9000000001');
    const kiran = await person('Kiran Desai');
    const ravi = await person('Ravi Kumar');
    expect((await call(owner, '/owner/staff/' + kiran.id, { active: false }, 'PATCH')).status).toBe(200);
    const mine = (await salaryRows(owner, thisMonth)).find((r) => r.userId === kiran.id)!;
    expect(mine).toMatchObject({ leftOn: todayIst(), released: false });

    expect((await call(owner, '/owner/salaries/release', { month: thisMonth, userIds: [ravi.id] })).status).toBe(409);
    expect((await call(owner, '/owner/salaries/release', { month: shiftMonth(thisMonth, 1), userIds: [kiran.id] })).status).toBe(409);
    // Asking for both saves only the leaver.
    expect(await call(owner, '/owner/salaries/release', { month: thisMonth, userIds: [kiran.id, ravi.id] })).toMatchObject({ status: 200, data: { released: 1 } });
    expect(await prisma.payslip.count({ where: { userId: ravi.id, month: thisMonth } })).toBe(0);
    const slip = await prisma.payslip.findFirstOrThrow({ where: { userId: kiran.id, month: thisMonth } });
    expect(slip).toMatchObject({ status: 'Released', workingDays: mine.workingDays, netMinor: mine.netMinor });
    expect((await salaryRows(owner, thisMonth)).find((r) => r.userId === kiran.id)).toMatchObject({ released: true, leftOn: todayIst() });
    expect((await prisma.auditEvent.findFirstOrThrow({ where: { action: 'payslip.release', detail: { startsWith: 'Kiran Desai' } }, orderBy: { createdAt: 'desc' } })).detail).toContain(thisMonth);
    // The manager can't save anyone's pay.
    const priya = await login('9000000005');
    expect((await call(priya, '/owner/salaries/release', { month: thisMonth, userIds: [kiran.id] })).status).toBe(403);
  }, 30_000);

  it('someone switched off before leaving days were kept stays off Salaries, as before', async () => {
    const owner = await login('9000000001');
    const meena = await person('Meena Pillai');
    await prisma.user.update({ where: { id: meena.id }, data: { active: false, leftOn: null } });
    expect((await salaryRows(owner, lastMonth)).some((r) => r.userId === meena.id && !r.released)).toBe(false);
    await prisma.user.update({ where: { id: meena.id }, data: { active: true } });
  }, 30_000);
});

describe('the last day at work', () => {
  const thisMonth = todayIst().slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, -1);
  const monthBefore = shiftMonth(thisMonth, -2);
  const patch = async (jar: Jar, id: string, body: unknown) => call(jar, `/owner/staff/${id}`, body, 'PATCH');

  it('is picked when marking as left: not after today, not before joining, not inside a saved month', async () => {
    const owner = await login('9000000001');
    const arjun = await person('Arjun Gowda');
    const joined = `${shiftMonth(thisMonth, -6)}-01`;
    await prisma.user.update({ where: { id: arjun.id }, data: { joiningDate: joined } });
    // The demo saved the month before last for him.
    expect(await prisma.payslip.count({ where: { userId: arjun.id, month: monthBefore, status: 'Released' } })).toBe(1);

    expect(await patch(owner, arjun.id, { leftOn: `${lastMonth}-12` })).toMatchObject({ status: 400, data: { error: 'Mark Arjun as left to set their last day.' } });
    expect(await patch(owner, arjun.id, { active: false, leftOn: addDays(todayIst(), 1) })).toMatchObject({ status: 400, data: { error: 'The last day can’t be after today.' } });
    expect(await patch(owner, arjun.id, { active: false, leftOn: addDays(joined, -1) })).toMatchObject({ status: 400, data: { error: `Arjun joined on ${dayWords(joined)}. Pick that day or later.` } });
    const endOfSaved = addDays(`${lastMonth}-01`, -1);
    const savedName = new Date(`${monthBefore}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    expect(await patch(owner, arjun.id, { active: false, leftOn: `${monthBefore}-15` })).toMatchObject({ status: 400,
      data: { error: `Arjun’s payslip for ${savedName} is already saved and pays the whole month. Pick ${dayWords(endOfSaved)} or later.` } });
    expect(await patch(owner, arjun.id, { active: false, leftOn: '2026-02-30' })).toMatchObject({ status: 400 });
    // Nothing was changed by the refusals.
    expect(await person('Arjun Gowda')).toMatchObject({ active: true, leftOn: null });

    const sessionBefore = (await person('Arjun Gowda')).sessionVersion;
    expect((await patch(owner, arjun.id, { active: false, leftOn: `${lastMonth}-12` })).status).toBe(200);
    const after = await person('Arjun Gowda');
    expect(after).toMatchObject({ active: false, leftOn: `${lastMonth}-12` });
    expect(after.sessionVersion).toBe(sessionBefore + 1);
    expect((await lastEdit('staff.edit', 'Arjun Gowda')).detail).toBe(`Arjun Gowda (marked as left, last day ${dayWords(`${lastMonth}-12`)})`);
    // His last salary is last month's, paid up to the 12th; he isn't on this month's.
    const rows = (await call<{ rows: SalaryRow[] }>(owner, `/owner/salaries?month=${lastMonth}`)).data.rows;
    expect(rows.find((r) => r.userId === arjun.id)).toMatchObject({ leftOn: `${lastMonth}-12`, released: false });
    expect((await call<{ rows: SalaryRow[] }>(owner, `/owner/salaries?month=${thisMonth}`)).data.rows.some((r) => r.userId === arjun.id)).toBe(false);
  }, 30_000);

  it('can be corrected for someone already gone, with the same checks, and is logged as a change', async () => {
    const owner = await login('9000000001');
    const arjun = await person('Arjun Gowda');
    expect((await patch(owner, arjun.id, { leftOn: `${lastMonth}-20` })).status).toBe(200);
    expect(await person('Arjun Gowda')).toMatchObject({ active: false, leftOn: `${lastMonth}-20` });
    expect((await lastEdit('staff.edit', 'Arjun Gowda')).detail).toBe(`Arjun Gowda (last day ${dayWords(`${lastMonth}-12`)} → ${dayWords(`${lastMonth}-20`)})`);
    expect((await patch(owner, arjun.id, { leftOn: `${monthBefore}-10` })).status).toBe(400);
    // The day the saved month ends is fine; he is then off last month's Salaries.
    const endOfSaved = addDays(`${lastMonth}-01`, -1);
    expect((await patch(owner, arjun.id, { leftOn: endOfSaved })).status).toBe(200);
    expect((await call<{ rows: SalaryRow[] }>(owner, `/owner/salaries?month=${lastMonth}`)).data.rows.some((r) => r.userId === arjun.id)).toBe(false);
    // Saving the sheet with the same day logs no change.
    expect((await patch(owner, arjun.id, { leftOn: endOfSaved })).status).toBe(200);
    expect((await lastEdit('staff.edit', 'Arjun Gowda')).detail).toBe('Arjun Gowda');
  }, 30_000);

  it('the manager can’t set it; bringing someone back clears it whatever is sent', async () => {
    const owner = await login('9000000001');
    const arjun = await person('Arjun Gowda');
    const priya = await login('9000000005');
    expect((await patch(priya, arjun.id, { leftOn: `${lastMonth}-25` })).status).toBe(403);
    expect((await patch(owner, arjun.id, { active: true, leftOn: `${lastMonth}-25` })).status).toBe(200);
    expect(await person('Arjun Gowda')).toMatchObject({ active: true, leftOn: null });
    expect((await lastEdit('staff.edit', 'Arjun Gowda')).detail).toBe('Arjun Gowda (brought back)');
    // Marking as left with no day given still means today.
    expect((await patch(owner, arjun.id, { active: false })).status).toBe(200);
    expect((await person('Arjun Gowda')).leftOn).toBe(todayIst());
    expect((await patch(owner, arjun.id, { active: true })).status).toBe(200);
  }, 30_000);

  it('the line under the box says where pay stops', async () => {
    const { lastDayHint, todayInIndia } = await import('../../frontend/src/leaving');
    expect(todayInIndia(new Date('2026-12-03T20:00:00Z'))).toBe('2026-12-04');
    expect(lastDayHint('Ravi', '2026-12-04', '2026-12-04', true)).toBe('Their pay counts up to today. Save their last payslip on Salaries for December 2026. Ravi is signed out and can’t punch in any more.');
    expect(lastDayHint('Ravi', '2026-11-28', '2026-12-04', true)).toBe('Their pay counts up to 28 Nov 2026; the days after it aren’t paid or counted as absent. Save their last payslip on Salaries for November 2026. Ravi is signed out and can’t punch in any more.');
    expect(lastDayHint('Ravi', '2026-11-28', '2026-12-04', false)).toBe('Their pay counts up to 28 Nov 2026; the days after it aren’t paid or counted as absent. Save their last payslip on Salaries for November 2026.');
    expect(lastDayHint('Ravi', '2026-12-05', '2026-12-04', true)).toBe('The last day can’t be after today.');
    expect(lastDayHint('Ravi', '', '2026-12-04', true)).toBe('Pick the last day they worked.');
  });
});

describe('what the Staff screen says after someone leaves', () => {
  it('the card and the list line say whether the last salary is saved', async () => {
    const { lastSalary, leavingCard, leftRowNote, leftDay } = await import('../../frontend/src/leaving');
    expect(leftDay('2026-12-04')).toBe('4 Dec 2026');
    expect(lastSalary('2026-12-04', '2026-11')).toEqual({ state: 'notSaved', month: '2026-12' });
    expect(lastSalary('2026-12-04', '2026-12')).toEqual({ state: 'saved', month: '2026-12' });
    expect(lastSalary('2026-12-04', null)).toEqual({ state: 'notSaved', month: '2026-12' });
    expect(lastSalary(null, '2026-11')).toEqual({ state: 'unknown', month: null });

    const open = leavingCard('Ravi', '2026-12-04', '2026-11', '2 papers and bank details');
    expect(open.title).toBe('Ravi left on 4 Dec 2026');
    expect(open.body).toBe('Their last salary (December 2026) isn’t saved yet. Save it on Salaries: it counts their days up to 4 Dec 2026. Roll Call still keeps their 2 papers and bank details. Keep the bank details until it is paid, then remove them so a copy of their ID isn’t lying around.');
    expect(open.removeLabel).toBe('Remove anyway');
    const done = leavingCard('Ravi', '2026-12-04', '2026-12', '2 papers and bank details');
    expect(done.body).toBe('Their last salary (December 2026) is saved. Roll Call still keeps their 2 papers and bank details. Once it is paid you don’t need these. Remove them so a copy of their ID isn’t lying around. Attendance and payslips stay.');
    expect(done.removeLabel).toBe('Remove papers and details');
    // Nothing kept but the salary is open: just the salary line.
    expect(leavingCard('Ravi', '2026-12-04', null, '').body).toBe('Their last salary (December 2026) isn’t saved yet. Save it on Salaries: it counts their days up to 4 Dec 2026.');
    // Marked as left before the day was kept: the old wording.
    expect(leavingCard('Ravi', null, null, 'bank details')).toEqual({ title: 'Ravi left', removeLabel: 'Remove papers and details',
      body: 'Roll Call still keeps their bank details. Once the last salary is paid, you don’t need these. Remove them so a copy of their ID isn’t lying around. Attendance and payslips stay.' });

    expect(leftRowNote('2 papers', '2026-12-04', '2026-11')).toBe('Last salary not saved yet · Still keeping 2 papers');
    expect(leftRowNote('2 papers', '2026-12-04', '2026-12')).toBe('Still keeping 2 papers');
    expect(leftRowNote('', '2026-12-04', '2026-12')).toBe('');
    expect(leftRowNote('', null, null)).toBe('');
  });
});
