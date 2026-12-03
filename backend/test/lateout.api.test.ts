// End-to-end API test: a day-shift person who stays past midnight closes yesterday from the phone. The clock is
// pinned (only Date is faked) so the early-hours path runs whatever time the suite runs. Throwaway Postgres, as in
// the other API suites; never the dev database.
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const PORT = 45470 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-lateout-test-'));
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

/** Sets the clock to a time in India (IST is UTC+5:30). */
const at = (date: string, time: string) => vi.setSystemTime(new Date(`${date}T${time}:00+05:30`));

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('rollcall_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_test`;
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET = 'test-secret-that-is-long-enough-for-hs256';
  execSync('npx prisma db push --skip-generate', { cwd: backend, env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  ({ prisma } = await import('../src/lib/db.js'));
  const { app } = await import('../src/server.js');
  const s = app.listen(0);
  await new Promise((r) => s.once('listening', r));
  base = `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  server = s;
}, 120_000);

afterAll(async () => {
  vi.useRealTimers();
  server?.close();
  await prisma?.$disconnect();
  await pg.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}, 60_000);

describe('staying past midnight on a day shift, end to end', () => {
  const owner: Jar = { cookie: '' };
  const ravi: Jar = { cookie: '' };
  const meena: Jar = { cookie: '' };
  let raviId = '';
  const SHOP = { latitude: 12.9, longitude: 77.6, accuracy: 10 };
  const FAR = { latitude: 13.0, longitude: 77.6, accuracy: 10 };
  type Today = { date: string; next: string | null; lateOut: { date: string; timeIn: string } | null };
  type Err = { error: string; code?: string };
  type StillIn = { id: string; date: string; timeIn: string; onLunch: boolean; shiftOver: boolean; punches: Record<string, string>; shift: { name: string; end: string; night: boolean } };
  type Board = { date: string; stillIn: StillIn[] };

  it('setup: a shop on the 09:30 main shift with two staff', async () => {
    // Only Date is faked: timers and sockets run as normal, and the clock keeps ticking from the pinned time.
    vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
    at('2026-11-09', '12:00');
    expect((await call(owner, '/auth/signup', { businessName: 'Late Night Tailors', name: 'Lata Owner', mobile: '9655555551', password: 'owner-pass-1' })).status).toBe(201);
    expect((await call(owner, '/owner/business', { latitude: SHOP.latitude, longitude: SHOP.longitude }, 'PATCH')).status).toBe(200);
    for (const [name, mobile, jar] of [['Ravi Kumar', '9655555552', ravi], ['Meena Pillai', '9655555553', meena]] as const) {
      const r = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name, mobile, monthlySalaryRupees: 18_000, joiningDate: '2026-01-01' });
      expect(r.status).toBe(201);
      if (name === 'Ravi Kumar') raviId = r.data.id;
      await call(jar, '/auth/login', { mobile, password: r.data.tempPassword });
      expect((await call(jar, '/auth/password', { password: `${name.split(' ')[0].toLowerCase()}-pass-1` })).status).toBe(200);
    }
  }, 30_000);

  it('Ravi comes in Tuesday morning; at 01:30 Wednesday his phone offers to close Tuesday', async () => {
    at('2026-11-10', '09:35');
    expect((await call(ravi, '/me/punch', { kind: 'In', ...SHOP })).status).toBe(201);
    expect((await call(ravi, '/me/today')).data.lateOut).toBeNull(); // his day is today's, nothing to close
    at('2026-11-11', '01:30');
    const t = await call<Today>(ravi, '/me/today');
    expect(t.data).toMatchObject({ date: '2026-11-11', next: 'In', lateOut: { date: '2026-11-10', timeIn: '09:35' } });
    // Meena never came in on Tuesday, so there is nothing for her to close.
    expect((await call<Today>(meena, '/me/today')).data.lateOut).toBeNull();
  });

  it('the owner’s Today at 01:30 lists Ravi as still in from Tuesday, with Tuesday’s row to fix', async () => {
    const t = await call<Board>(owner, '/owner/today');
    expect(t.data.date).toBe('2026-11-11');
    expect(t.data.stillIn).toHaveLength(1);
    expect(t.data.stillIn[0]).toMatchObject({ id: raviId, date: '2026-11-10', timeIn: '09:35', onLunch: false, shiftOver: false, shift: { night: false } });
    expect(t.data.stillIn[0].punches).toEqual({ In: '09:35' });
    // Looking back at another day's board gives no "still in" list.
    expect((await call<Board>(owner, '/owner/today?date=2026-11-10')).data.stillIn).toEqual([]);
  });

  it('only an Out, only from the shop; it goes on Tuesday, and only once', async () => {
    const wrongKind = await call<Err>(ravi, '/me/punch', { kind: 'In', ...SHOP, forYesterday: true });
    expect(wrongKind).toMatchObject({ status: 409, data: { code: 'lateOutClosed' } });
    const far = await call<Err>(ravi, '/me/punch', { kind: 'Out', ...FAR, forYesterday: true });
    expect(far).toMatchObject({ status: 422, data: { code: 'outside' } });
    const none = await call<Err>(meena, '/me/punch', { kind: 'Out', ...SHOP, forYesterday: true });
    expect(none).toMatchObject({ status: 409, data: { code: 'lateOutClosed' } });

    const ok = await call<{ date: string; time: string }>(ravi, '/me/punch', { kind: 'Out', ...SHOP, forYesterday: true });
    expect(ok.status).toBe(201);
    expect(ok.data.date).toBe('2026-11-10');
    const saved = await prisma.punch.findMany({ where: { userId: raviId }, orderBy: { date: 'asc' } });
    expect(saved.map((p) => [p.date, p.kind])).toEqual([['2026-11-10', 'In'], ['2026-11-10', 'Out']]);
    expect(saved[1].time).toMatch(/^01:3\d$/);
    const after = await call<Today & { yesterdayOut: { date: string; timeIn: string; timeOut: string; fixedByOwner: boolean } | null }>(ravi, '/me/today');
    expect(after.data).toMatchObject({ date: '2026-11-11', next: 'In', lateOut: null });
    // Today's timeline is empty, so the phone says where that Out went.
    expect(after.data.yesterdayOut).toEqual({ date: '2026-11-10', timeIn: '09:35', timeOut: saved[1].time, fixedByOwner: false });
    // Meena has nothing from yesterday.
    expect((await call<{ yesterdayOut: unknown }>(meena, '/me/today')).data.yesterdayOut).toBeNull();
    expect((await call<Err>(ravi, '/me/punch', { kind: 'Out', ...SHOP, forYesterday: true })).status).toBe(409);
    // Once he has punched out, the owner's board no longer lists him.
    expect((await call<Board>(owner, '/owner/today')).data.stillIn).toEqual([]);
  });

  it('the owner’s month shows Tuesday Present with the hours past midnight as overtime', async () => {
    const m = await call<{ people: { id: string; days: { date: string; status: string; overtimeMinutes?: number }[] }[] }>(owner, '/owner/month?month=2026-11');
    const tue = m.data.people.find((p) => p.id === raviId)!.days.find((d) => d.date === '2026-11-10')!;
    // 09:35 to about 01:30 is just under 16 hours: about 6h 55m over the 9-hour shift, in whole 15 minutes.
    expect(tue.status).toBe('Present');
    expect(tue.overtimeMinutes).toBe(405);
  });

  it('the owner can move Tuesday’s Out to 01:45 (next morning), but not to 06:00', async () => {
    at('2026-11-11', '11:00');
    const fix = (Out: string) => call<Err & { changes?: unknown[] }>(owner, '/owner/punches', { userId: raviId, date: '2026-11-10', times: { In: '09:35', LunchOut: null, LunchIn: null, Out }, reason: 'checked with Ravi' }, 'PUT');
    const moved = await fix('01:45');
    expect(moved.data.error).toBeUndefined();
    expect(moved.status).toBe(200);
    expect((await prisma.punch.findFirstOrThrow({ where: { userId: raviId, date: '2026-11-10', kind: 'Out' } })).time).toBe('01:45');
    expect((await fix('06:00')).data.error).toBe('Out (06:00) has to be after In (09:35).');
  });

  it('the "Out saved for Tuesday" note shows the owner’s fix and goes at 05:00', async () => {
    type Y = { yesterdayOut: { timeOut: string; fixedByOwner: boolean } | null };
    at('2026-11-11', '04:58');
    expect((await call<Y>(ravi, '/me/today')).data.yesterdayOut).toMatchObject({ timeOut: '01:45', fixedByOwner: true });
    at('2026-11-11', '05:00');
    expect((await call<Y>(ravi, '/me/today')).data.yesterdayOut).toBeNull();
  });

  it('after 05:00, or once today has a punch, yesterday is the owner’s to fix', async () => {
    at('2026-11-11', '09:40');
    expect((await call(ravi, '/me/punch', { kind: 'In', ...SHOP })).status).toBe(201);
    at('2026-11-12', '04:30');
    expect((await call<Today>(ravi, '/me/today')).data.lateOut).toEqual({ date: '2026-11-11', timeIn: '09:40' });
    at('2026-11-12', '05:05');
    expect((await call<Today>(ravi, '/me/today')).data.lateOut).toBeNull();
    expect((await call<Err>(ravi, '/me/punch', { kind: 'Out', ...SHOP, forYesterday: true })).data.code).toBe('lateOutClosed');
    // Back inside the window, but Ravi has already punched In today: the new day has begun.
    at('2026-11-12', '04:40');
    await prisma.punch.create({ data: { businessId: (await prisma.user.findUniqueOrThrow({ where: { id: raviId } })).businessId, userId: raviId, date: '2026-11-12', kind: 'In', time: '04:35', distanceMeters: 5 } });
    expect((await call<Today>(ravi, '/me/today')).data.lateOut).toBeNull();
    // The owner's board agrees: today has begun for Ravi, so he isn't "still in" from yesterday.
    expect((await call<Board>(owner, '/owner/today')).data.stillIn).toEqual([]);
    // ...and Month lists Wednesday's missing Out at once, not only from 05:00, so it is never off both screens.
    const m = await call<{ noOut: { id: string; date: string }[] }>(owner, '/owner/month?month=2026-11');
    expect(m.data.noOut.map((p) => [p.id, p.date])).toEqual([[raviId, '2026-11-11']]);
  });

  it('a night watchman shows as on shift at 03:00, and as "no Out" after his shift ends; gone at 14:00', async () => {
    const night = await call<{ id: string }>(owner, '/owner/shifts', { name: 'Night', start: '22:00', minutes: 480 });
    expect(night.status).toBe(201);
    const meenaId = (await prisma.user.findFirstOrThrow({ where: { mobile: '9655555553' } })).id;
    expect((await call(owner, `/owner/staff/${meenaId}`, { shiftId: night.data.id }, 'PATCH')).status).toBe(200);
    at('2026-11-13', '22:05');
    expect((await call(meena, '/me/punch', { kind: 'In', ...SHOP })).status).toBe(201);
    at('2026-11-14', '03:00');
    expect((await call(meena, '/me/punch', { kind: 'LunchOut', ...SHOP })).status).toBe(201);
    let t = await call<Board>(owner, '/owner/today');
    expect(t.data.date).toBe('2026-11-14');
    expect(t.data.stillIn).toHaveLength(1);
    expect(t.data.stillIn[0]).toMatchObject({ id: meenaId, date: '2026-11-13', timeIn: '22:05', onLunch: true, shiftOver: false, shift: { name: 'Night', end: '06:00', night: true } });
    // 07:00: the shift ended at 06:00 and she never punched out (or came back from lunch).
    at('2026-11-14', '07:00');
    t = await call<Board>(owner, '/owner/today');
    expect(t.data.stillIn[0]).toMatchObject({ id: meenaId, shiftOver: true });
    // The owner fixes the Out on Friday's row; she drops off the list.
    const fix = await call(owner, '/owner/punches', { userId: meenaId, date: '2026-11-13', times: { In: '22:05', LunchOut: '03:00', LunchIn: '03:30', Out: '06:00' }, reason: 'forgot to punch out' }, 'PUT');
    expect(fix.status).toBe(200);
    expect((await call<Board>(owner, '/owner/today')).data.stillIn).toEqual([]);
    // Another night with no Out: listed until 14:00 (the halfway point to the next start), not after.
    at('2026-11-14', '22:00');
    expect((await call(meena, '/me/punch', { kind: 'In', ...SHOP })).status).toBe(201);
    at('2026-11-15', '13:55');
    expect((await call<Board>(owner, '/owner/today')).data.stillIn.map((p) => p.id)).toEqual([meenaId]);
    at('2026-11-15', '14:05');
    expect((await call<Board>(owner, '/owner/today')).data.stillIn).toEqual([]);
  });

  it('Month lists days with no Out once the phone can’t close them; Salaries counts them; a fix or a saved payslip clears them', async () => {
    type Month = { people: { id: string; days: { date: string; noOut?: boolean }[] }[]; noOut: { id: string; name: string; date: string; timeIn: string; punches: Record<string, string> }[] };
    type Salaries = { rows: { userId: string; released: boolean; noOutDays: number }[] };
    const meenaId = (await prisma.user.findFirstOrThrow({ where: { mobile: '9655555553' } })).id;
    const month = () => call<Month>(owner, '/owner/month?month=2026-11');
    const noOutDays = async () => Object.fromEntries((await call<Salaries>(owner, '/owner/salaries?month=2026-11')).data.rows.map((r) => [r.userId, r.noOutDays]));
    // 13:55: Meena's Saturday night (no Out) is still on Today's "still in" card, so Month doesn't list it yet.
    at('2026-11-15', '13:55');
    let m = await month();
    expect(m.data.noOut.map((p) => [p.id, p.date])).toEqual([[raviId, '2026-11-11'], [raviId, '2026-11-12']]);
    // 14:05: the card has dropped it, so Month picks it up. Oldest first; each is that date's board row for the fix sheet.
    at('2026-11-15', '14:05');
    m = await month();
    expect(m.data.noOut.map((p) => [p.id, p.date])).toEqual([[raviId, '2026-11-11'], [raviId, '2026-11-12'], [meenaId, '2026-11-14']]);
    expect(m.data.noOut[0]).toMatchObject({ name: 'Ravi Kumar', timeIn: '09:40', punches: { In: '09:40' } });
    // The grid marks the same days; Tuesday (with its 01:45 Out) and Meena's fixed Friday aren't marked.
    expect(m.data.people.find((p) => p.id === raviId)!.days.filter((d) => d.noOut).map((d) => d.date)).toEqual(['2026-11-11', '2026-11-12']);
    expect(m.data.people.find((p) => p.id === meenaId)!.days.filter((d) => d.noOut).map((d) => d.date)).toEqual(['2026-11-14']);
    expect(await noOutDays()).toEqual({ [raviId]: 2, [meenaId]: 1 });

    // The owner adds Wednesday's Out from the list: it goes away.
    const fix = await call(owner, '/owner/punches', { userId: raviId, date: '2026-11-11', times: { In: '09:40', LunchOut: null, LunchIn: null, Out: '18:40' }, reason: 'forgot to punch out' }, 'PUT');
    expect(fix.status).toBe(200);
    expect((await month()).data.noOut.map((p) => [p.id, p.date])).toEqual([[raviId, '2026-11-12'], [meenaId, '2026-11-14']]);
    expect(await noOutDays()).toEqual({ [raviId]: 1, [meenaId]: 1 });

    // Once Ravi's November payslip is saved his days can't change, so they leave the list; Meena's stays.
    at('2026-12-02', '10:00');
    expect((await call(owner, '/owner/salaries/release', { month: '2026-11', userIds: [raviId] })).status).toBe(200);
    expect((await month()).data.noOut.map((p) => [p.id, p.date])).toEqual([[meenaId, '2026-11-14']]);
    expect(await noOutDays()).toEqual({ [raviId]: 0, [meenaId]: 1 });
  });

  it('on the 1st before 05:00: an In today moves last month’s open day from Still in to that month’s list', async () => {
    at('2026-11-20', '10:00');
    const add = await call<{ id: string }>(owner, '/owner/staff', { name: 'Kiran Desai', mobile: '9655555554', monthlySalaryRupees: 15_000, joiningDate: '2026-11-01' });
    expect(add.status).toBe(201);
    const kiranId = add.data.id;
    const businessId = (await prisma.user.findUniqueOrThrow({ where: { id: kiranId } })).businessId;
    await prisma.punch.create({ data: { businessId, userId: kiranId, date: '2026-11-30', kind: 'In', time: '09:35', distanceMeters: 5 } });
    const kiranListed = async () => (await call<{ noOut: { id: string; date: string }[] }>(owner, '/owner/month?month=2026-11')).data.noOut.filter((p) => p.id === kiranId).map((p) => p.date);
    const kiranStillIn = async () => (await call<Board>(owner, '/owner/today')).data.stillIn.some((p) => p.id === kiranId);
    // 04:30 on 1 Dec, nothing today yet: his phone can still close Monday, so he is on Still in, not on November's list.
    at('2026-12-01', '04:30');
    expect(await kiranStillIn()).toBe(true);
    expect(await kiranListed()).toEqual([]);
    // He punches In at 04:35: Still in lets him go and November's list picks up Monday straight away.
    await prisma.punch.create({ data: { businessId, userId: kiranId, date: '2026-12-01', kind: 'In', time: '04:35', distanceMeters: 5 } });
    at('2026-12-01', '04:40');
    expect(await kiranStillIn()).toBe(false);
    expect(await kiranListed()).toEqual(['2026-11-30']);
  });
});
