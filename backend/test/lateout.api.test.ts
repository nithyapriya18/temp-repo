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
    expect((await call<Today>(ravi, '/me/today')).data).toMatchObject({ date: '2026-11-11', next: 'In', lateOut: null });
    expect((await call<Err>(ravi, '/me/punch', { kind: 'Out', ...SHOP, forYesterday: true })).status).toBe(409);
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
  });
});
