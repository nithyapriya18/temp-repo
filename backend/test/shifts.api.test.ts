// End-to-end API test for shifts (named shifts besides the main one; each person's late and overtime follow their
// shift), against a throwaway Postgres made just for this run (its own temp folder and port; never the dev database).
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
const PORT = 45310 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-shifts-test-'));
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

type Row = { userId: string; workingDays: number; overtimeMinutes: number; overtimeMinor: number; released: boolean };
type GridDay = { date: string; status: string; overtimeMinutes?: number };

describe('shifts, end to end', () => {
  const owner: Jar = { cookie: '' };
  const other: Jar = { cookie: '' };
  const ashaJar: Jar = { cookie: '' };
  const bilalJar: Jar = { cookie: '' };
  let asha = ''; // main shift 09:30, 9h
  let bilal = ''; // Evening 14:00, 8h
  let evening = '';
  let businessId = '';
  let lastMonth = '';
  let lastWork: string[] = [];
  const SALARY = 2_400_000;

  const grid = async (id: string) => (await call<{ people: { id: string; days: GridDay[] }[] }>(owner, `/owner/month?month=${lastMonth}`)).data.people.find((p) => p.id === id)!.days;
  const salaryRow = async (id: string) => (await call<{ rows: Row[] }>(owner, `/owner/salaries?month=${lastMonth}`)).data.rows.find((r) => r.userId === id)!;

  it('setup: an owner with two staff on the main shift', async () => {
    lastMonth = rules.nextMonth(rules.todayIst().slice(0, 7), -1);
    lastWork = rules.datesOfMonth(lastMonth).filter((d) => rules.weekday(d) !== 0);
    expect((await call(owner, '/auth/signup', { businessName: 'Two Shift Hotel', name: 'Hari Owner', mobile: '9633333333', password: 'owner-pass-1' })).status).toBe(201);
    expect((await call(other, '/auth/signup', { businessName: 'Other Place', name: 'Olga Other', mobile: '9644444444', password: 'other-pass-1' })).status).toBe(201);
    expect((await call(owner, '/owner/business', { overtimeRate: 1.5, latitude: 12.9, longitude: 77.6 }, 'PATCH')).status).toBe(200);
    for (const [name, mobile, jar] of [['Asha Rao', '9677777771', ashaJar], ['Bilal Khan', '9677777772', bilalJar]] as const) {
      const r = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name, mobile, monthlySalaryRupees: SALARY / 100, joiningDate: '2026-01-01' });
      expect(r.status).toBe(201);
      if (name === 'Asha Rao') asha = r.data.id; else bilal = r.data.id;
      await call(jar, '/auth/login', { mobile, password: r.data.tempPassword });
      expect((await call(jar, '/auth/password', { password: `${name.split(' ')[0].toLowerCase()}-pass-1` })).status).toBe(200);
    }
    businessId = (await prisma.user.findUniqueOrThrow({ where: { id: asha } })).businessId;
    const s = await call(owner, '/owner/shifts');
    expect(s.data).toEqual({ main: { id: null, name: 'Main shift', start: '09:30', minutes: 540, hours: '09:30–18:30', people: 2 }, shifts: [] });
    expect((await call<{ shifts: unknown[] }>(owner, '/owner/staff')).data.shifts).toEqual([]);
  }, 30_000); // three sign-ups and two staff passwords (bcrypt), while the other API suites run in parallel

  it('bad shifts are refused; staff and other businesses can’t touch shifts', async () => {
    const bad = async (body: unknown) => (await call<{ error: string }>(owner, '/owner/shifts', body));
    expect((await bad({ name: 'Night', start: '22:00', minutes: 17 * 60 })).data.error).toMatch(/at most 16/);
    expect((await bad({ name: 'Main shift', start: '14:00', minutes: 480 })).status).toBe(400);
    expect((await bad({ name: 'Evening', start: '14:00', minutes: 200 })).status).toBe(400);
    expect((await bad({ name: 'Evening', start: '14:00' })).status).toBe(400);
    expect((await call(ashaJar, '/owner/shifts', { name: 'Evening', start: '14:00', minutes: 480 })).status).toBe(403);
    expect(await prisma.shift.count()).toBe(0);
  });

  it('the owner adds an Evening shift and puts Bilal on it', async () => {
    const r = await call<{ id: string }>(owner, '/owner/shifts', { name: 'Evening', start: '14:00', minutes: 480 });
    expect(r.status).toBe(201);
    evening = r.data.id;
    expect((await call(owner, '/owner/shifts', { name: 'Evening', start: '15:00', minutes: 480 })).status).toBe(409);
    // Another business's shift can't be given to our staff, and they can't change or remove ours.
    const theirs = await call<{ id: string }>(other, '/owner/shifts', { name: 'Morning', start: '07:00', minutes: 480 });
    expect((await call(owner, `/owner/staff/${bilal}`, { shiftId: theirs.data.id }, 'PATCH')).status).toBe(400);
    expect((await call(other, `/owner/shifts/${evening}`, { start: '15:00' }, 'PATCH')).status).toBe(404);
    expect((await call(other, `/owner/shifts/${evening}`, undefined, 'DELETE')).status).toBe(404);
    expect((await call(owner, `/owner/staff/${bilal}`, { shiftId: evening }, 'PATCH')).status).toBe(200);
    const staff = await call<{ shifts: { id: string; name: string; hours: string }[]; people: { id: string; shiftId: string | null; shiftName: string | null }[] }>(owner, '/owner/staff');
    expect(staff.data.shifts).toEqual([{ id: evening, name: 'Evening', hours: '14:00–22:00' }]);
    expect(staff.data.people.find((p) => p.id === bilal)).toMatchObject({ shiftId: evening, shiftName: 'Evening' });
    expect(staff.data.people.find((p) => p.id === asha)).toMatchObject({ shiftId: null, shiftName: null });
    const s = await call<{ main: { people: number }; shifts: { name: string; people: number }[] }>(owner, '/owner/shifts');
    expect(s.data.main.people).toBe(1);
    expect(s.data.shifts).toMatchObject([{ name: 'Evening', people: 1, hours: '14:00–22:00' }]);
  });

  it('the same 14:00–23:00 day is Late with no overtime on the main shift, and on time with 1h overtime on Evening', async () => {
    await prisma.punch.createMany({ data: lastWork.flatMap((date) => [asha, bilal].flatMap((userId) => [
      { businessId, userId, date, kind: 'In', time: '14:00', distanceMeters: 5 }, { businessId, userId, date, kind: 'Out', time: '23:00', distanceMeters: 5 }])) });
    const a = await grid(asha);
    const b = await grid(bilal);
    expect(a.filter((d) => lastWork.includes(d.date)).every((d) => d.status === 'Late' && !d.overtimeMinutes)).toBe(true);
    expect(b.filter((d) => lastWork.includes(d.date)).every((d) => d.status === 'Present' && d.overtimeMinutes === 60)).toBe(true);
    const ra = await salaryRow(asha);
    const rb = await salaryRow(bilal);
    expect(ra).toMatchObject({ overtimeMinutes: 0, overtimeMinor: 0 });
    // The hourly rate is over Bilal's own 8-hour shift: monthly ÷ working days ÷ 480 minutes × 1.5.
    const minutes = 60 * lastWork.length;
    expect(rb.overtimeMinutes).toBe(minutes);
    expect(rb.overtimeMinor).toBe(Math.round((SALARY * minutes * 1.5) / (rb.workingDays * 480)));
  });

  it('the day board gives each person their own late cut-off and shift; staff see their shift on My day', async () => {
    const board = await call<{ lateAfter: string; people: { id: string; lateAfter: string; shift: { id: string | null; name: string; start: string } }[] }>(owner, '/owner/today');
    expect(board.data.lateAfter).toBe('09:40');
    expect(board.data.people.find((p) => p.id === asha)).toMatchObject({ lateAfter: '09:40', shift: { id: null, name: 'Main shift', start: '09:30' } });
    expect(board.data.people.find((p) => p.id === bilal)).toMatchObject({ lateAfter: '14:10', shift: { id: evening, name: 'Evening', start: '14:00' } });
    expect((await call(bilalJar, '/me/today')).data).toMatchObject({ shiftStart: '14:00', shiftName: 'Evening', shiftEnd: '22:00' });
    expect((await call(ashaJar, '/me/today')).data).toMatchObject({ shiftStart: '09:30', shiftName: null });
  });

  it('a saved payslip keeps its overtime when the shift changes later; changing a shift is audited', async () => {
    const before = await salaryRow(bilal);
    expect((await call(owner, '/owner/salaries/release', { month: lastMonth, userIds: [bilal] })).status).toBe(200);
    expect((await call(owner, `/owner/shifts/${evening}`, { start: '13:00', minutes: 600 }, 'PATCH')).status).toBe(200);
    expect(await salaryRow(bilal)).toMatchObject({ released: true, overtimeMinutes: before.overtimeMinutes, overtimeMinor: before.overtimeMinor });
    expect((await call(owner, `/owner/shifts/${evening}`, { name: 'Main shift' }, 'PATCH')).status).toBe(400);
    expect((await call(owner, `/owner/shifts/${evening}`, { minutes: 17 * 60 }, 'PATCH')).data.error).toMatch(/at most 16/);
    const audit = (await prisma.auditEvent.findMany({ where: { businessId, action: { startsWith: 'shift' } }, orderBy: { createdAt: 'asc' } })).map((e) => `${e.action}: ${e.detail}`);
    expect(audit).toEqual(['shift.add: Evening 14:00–22:00', 'shift.edit: Evening 14:00–22:00 → Evening 13:00–23:00']);
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'staff.edit', detail: 'Bilal Khan (shift → Evening)' } })).not.toBeNull();
  });

  it('a night shift: early-hours In is late and goes on the evening it began; hours and overtime run past midnight; owner fixes accept Out at 06:00', async () => {
    const r = await call<{ id: string }>(owner, '/owner/shifts', { name: 'Night', start: '22:00', minutes: 480 });
    expect(r.status).toBe(201);
    const night = r.data.id;
    expect((await call(owner, '/owner/shifts')).data.shifts).toMatchObject([{ name: 'Evening' }, { name: 'Night', hours: '22:00–06:00 next day' }]);
    expect((await call(owner, `/owner/staff/${asha}`, { shiftId: night }, 'PATCH')).status).toBe(200);
    // Staff see the end as next day, and on Punch the shift's date (yesterday's, in the early hours).
    const now = rules.timeNowIst();
    const me = await call(ashaJar, '/me/today');
    expect(me.data).toMatchObject({ shiftStart: '22:00', shiftEnd: '06:00', night: true, today: rules.todayIst(),
      date: rules.workDate(rules.todayIst(), now, 14 * 60) });
    // Punches the month before last (that month has no saved payslips): stored on the date the shift began.
    const month = rules.nextMonth(lastMonth, -1);
    const [d1, d2, d3, d4] = rules.datesOfMonth(month).filter((d) => rules.weekday(d) !== 0 && rules.weekday(d) !== 6).slice(0, 4);
    const p = (date: string, kind: string, time: string) => ({ businessId, userId: asha, date, kind, time, distanceMeters: 5 });
    await prisma.punch.createMany({ data: [p(d1, 'In', '22:05'), p(d1, 'Out', '07:00'), p(d2, 'In', '00:30'), p(d2, 'Out', '06:00')] });
    const days = (await call<{ people: { id: string; days: GridDay[] }[] }>(owner, `/owner/month?month=${month}`)).data.people.find((x) => x.id === asha)!.days;
    expect(days.find((d) => d.date === d1)).toMatchObject({ status: 'Present', overtimeMinutes: 45 }); // 8h55m on an 8h shift
    expect(days.find((d) => d.date === d2)).toMatchObject({ status: 'Late' });
    expect(days.find((d) => d.date === d2)!.overtimeMinutes).toBeUndefined();
    // The owner fixes a night with a forgotten Out: 22:00 to 06:00 is in order; 22:00 to 21:00 isn't.
    const fix = (date: string, times: Record<string, string>) => call<{ error?: string }>(owner, '/owner/punches', { userId: asha, date, times, reason: 'phone died' }, 'PUT');
    expect((await fix(d3, { In: '22:00', LunchOut: '02:00', LunchIn: '02:30', Out: '06:00' })).status).toBe(200);
    expect((await fix(d4, { In: '22:00', Out: '21:00' })).data.error).toBe('Out (21:00) has to be after In (22:00).');
    const after = (await call<{ people: { id: string; days: GridDay[] }[] }>(owner, `/owner/month?month=${month}`)).data.people.find((x) => x.id === asha)!.days;
    expect(after.find((d) => d.date === d3)).toMatchObject({ status: 'Present' });
    // Removing the Night shift puts Asha back on the main shift.
    expect((await call(owner, `/owner/shifts/${night}`, undefined, 'DELETE')).data).toEqual({ ok: true, moved: 1 });
  });

  // Starts set relative to now, so the test means the same whatever the time of day (shifts may cross midnight).
  let mainStart = '';
  let eveningStart = '';
  it('punching in: late is checked against the person’s own shift', async () => {
    const now = rules.timeNowIst();
    // Main shift starts now with 2 hours' grace (Asha is on time); Evening started 3 hours ago (Bilal is late).
    mainStart = now;
    eveningStart = rules.clockAfter(now, -180);
    const today = rules.todayIst();
    expect((await call(owner, '/owner/business', { shiftStart: mainStart, shiftMinutes: 240, graceMinutes: 120, weeklyOff: (rules.weekday(today) + 1) % 7 }, 'PATCH')).status).toBe(200);
    expect((await call(owner, `/owner/shifts/${evening}`, { start: eveningStart, minutes: 240 }, 'PATCH')).status).toBe(200);
    // Evening may have begun yesterday evening (it is 01:00 now, say): then the punch goes on yesterday's date.
    const bilalDate = rules.workDate(today, now, rules.nightSplit({ start: eveningStart, minutes: 240 }));
    const punch = { kind: 'In', latitude: 12.9, longitude: 77.6, accuracy: 10 };
    const b = await call<{ needReason?: boolean }>(bilalJar, '/me/punch', punch);
    expect(b.status).toBe(422);
    expect(b.data.needReason).toBe(true);
    // Staff answers carry a message code, so the app can show them in the person's language.
    expect(b.data).toMatchObject({ code: 'lateNeedReason', vars: {}, error: 'You’re late today. Pick or type a reason so the owner knows.' });
    // Dots and spaces aren't a reason; a reason typed in Hindi is (it has no ASCII letters at all).
    expect((await call<{ needReason?: boolean }>(bilalJar, '/me/punch', { ...punch, lateReason: ' . . ' })).data.needReason).toBe(true);
    const hindi = await call<{ late: boolean }>(bilalJar, '/me/punch', { ...punch, lateReason: 'बस देर से आई' });
    expect(hindi.status).toBe(201);
    expect(hindi.data.late).toBe(true);
    expect((await prisma.punch.findFirst({ where: { userId: bilal, kind: 'In', date: bilalDate } }))?.lateReason).toBe('बस देर से आई');
    // Punching In twice, and a lunch punch from far away, come back with their codes and values.
    expect((await call(bilalJar, '/me/punch', punch)).data).toMatchObject({ code: 'stepDone' });
    const far = await call<{ code: string; vars: Record<string, string>; distance: number }>(bilalJar, '/me/punch', { ...punch, kind: 'LunchOut', latitude: 13.0 });
    expect(far.status).toBe(422);
    expect(far.data.code).toBe('outside');
    expect(far.data.vars).toEqual({ distance: String(far.data.distance), radius: expect.stringMatching(/^\d+$/) });
    // Owner answers stay plain English with no code.
    expect((await call(owner, `/owner/shifts/${evening}`, { minutes: 100 }, 'PATCH')).data).not.toHaveProperty('code');
    const a = await call<{ late: boolean }>(ashaJar, '/me/punch', punch);
    expect(a.status).toBe(201);
    expect(a.data.late).toBe(false);
  });

  it('removing a shift moves its people back to the main shift; Excel shows each person’s shift and the shifts', async () => {
    const xlsx = await fetch(`${base}/api/owner/export.xlsx`, { headers: { cookie: owner.cookie } });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await xlsx.arrayBuffer()) as unknown as ArrayBuffer);
    const staffRows = wb.getWorksheet('Staff')!.getSheetValues().slice(2).map((r) => (r as unknown[]).slice(1));
    expect(staffRows.find((r) => r[0] === 'Bilal Khan')?.[7]).toBe('Evening');
    expect(staffRows.find((r) => r[0] === 'Asha Rao')?.[7]).toBe('Main shift');
    expect(staffRows.find((r) => r[0] === 'Hari Owner')?.[7]).toBe('');
    const shiftRows = wb.getWorksheet('Shifts')!.getSheetValues().slice(2).map((r) => (r as unknown[]).slice(1));
    const ends = (start: string) => `${rules.clockAfter(start, 240)}${rules.isOvernight({ start, minutes: 240 }) ? ' next day' : ''}`;
    expect(shiftRows).toEqual([['Main shift', mainStart, ends(mainStart), 4, 1], ['Evening', eveningStart, ends(eveningStart), 4, 1]]);

    const r = await call<{ moved: number }>(owner, `/owner/shifts/${evening}`, undefined, 'DELETE');
    expect(r.data).toEqual({ ok: true, moved: 1 });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: bilal } })).shiftId).toBeNull();
    expect((await call(owner, `/owner/shifts/${evening}`, undefined, 'DELETE')).status).toBe(404);
    expect((await call(bilalJar, '/me/today')).data).toMatchObject({ shiftStart: mainStart, shiftName: null });
    expect(await prisma.auditEvent.findFirst({ where: { businessId, action: 'shift.remove', detail: `Evening ${rules.shiftHoursText({ start: eveningStart, minutes: 240 })} (1 moved to Main shift)` } })).not.toBeNull();
  });
});
