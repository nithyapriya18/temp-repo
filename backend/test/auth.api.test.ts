// Sign in, first password and a session that ends: every error a staff member can meet here carries a code,
// so the app shows it in their language. Runs on a throwaway Postgres (never the dev database).
import { execSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import EmbeddedPostgres from 'embedded-postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { serverErrorIn, STRINGS } from '../../frontend/src/i18n';

// Its own port block (see advances.api.test.ts), since test files run side by side.
const PORT = 45480 + Math.floor(Math.random() * 9);
const dir = mkdtempSync(join(tmpdir(), 'rollcall-auth-test-'));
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

beforeAll(async () => {
  await pg.initialise();
  await pg.start();
  await pg.createDatabase('rollcall_auth_test');
  const url = `postgresql://postgres:postgres@127.0.0.1:${PORT}/rollcall_auth_test`;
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
  server?.close();
  await prisma?.$disconnect();
  await pg.stop().catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}, 60_000);

describe('sign in and session messages carry codes', () => {
  const owner: Jar = { cookie: '' };
  const ravi: Jar = { cookie: '' };
  let raviId = '';
  let temp = '';

  it('a wrong password answers badLogin, shown in the phone’s language', async () => {
    expect((await call(owner, '/auth/signup', { businessName: 'Auth Stores', name: 'Asha Owner', mobile: '9811111111', password: 'owner-pass-1' })).status).toBe(201);
    const add = await call<{ id: string; tempPassword: string }>(owner, '/owner/staff', { name: 'Ravi Kumar', mobile: '9822222222', monthlySalaryRupees: 15000, joiningDate: '2026-01-01' });
    expect(add.status).toBe(201);
    raviId = add.data.id;
    temp = add.data.tempPassword;
    const bad = await call(null, '/auth/login', { mobile: '9822222222', password: 'not-it-123' });
    expect(bad.status).toBe(401);
    expect(bad.data).toMatchObject({ code: 'badLogin', error: STRINGS.err_badLogin.en });
    expect(serverErrorIn('hi', bad.data)).toBe(STRINGS.err_badLogin.hi);
    // An unknown number reads the same, so the screen never says which numbers have accounts.
    expect((await call(null, '/auth/login', { mobile: '9899999999', password: 'not-it-123' })).data.code).toBe('badLogin');
  });

  it('before choosing a password, staff screens answer choosePasswordFirst; a short one answers passwordShort', async () => {
    expect((await call(ravi, '/auth/login', { mobile: '9822222222', password: temp })).data.mustChangePassword).toBe(true);
    const blocked = await call(ravi, '/me/today');
    expect(blocked.status).toBe(403);
    expect(blocked.data).toMatchObject({ code: 'choosePasswordFirst', mustChangePassword: true });
    const short = await call(ravi, '/auth/password', { password: 'abc' });
    expect(short.status).toBe(400);
    expect(short.data).toMatchObject({ code: 'passwordShort' });
    expect(serverErrorIn('ta', short.data)).toBe(STRINGS.err_passwordShort.ta);
    expect((await call(ravi, '/auth/password', { password: 'ravi-pass-1' })).status).toBe(200);
    expect((await call(ravi, '/me/today')).status).toBe(200);
  });

  it('a session that ended answers 401 signInAgain on staff screens (no cookie, or the owner reset the password)', async () => {
    const none = await call(null, '/me/today');
    expect(none.status).toBe(401);
    expect(none.data).toMatchObject({ code: 'signInAgain' });
    expect(serverErrorIn('kn', none.data)).toBe(STRINGS.err_signInAgain.kn);
    // The owner resets Ravi's password: his phone's session ends at once.
    expect((await call(owner, `/owner/staff/${raviId}/reset-password`, {})).status).toBe(200);
    const ended = await call(ravi, '/me/pay');
    expect(ended.status).toBe(401);
    expect(ended.data.code).toBe('signInAgain');
    // /auth/me never errors: it says "nobody", so a fresh open shows sign-in without the "signed out" note.
    expect(await call(ravi, '/auth/me')).toEqual({ status: 200, data: { user: null } });
  });

  it('owner screens keep plain English (the code is only added where staff can meet it)', async () => {
    const r = await call(null, '/owner/today');
    expect(r.status).toBe(401);
    expect(r.data).toEqual({ error: 'Please sign in again.' });
  });

  it('too many sign-in tries answers 429 tooManyTries', async () => {
    let last = { status: 0, data: {} as any };
    for (let i = 0; i < 25 && last.status !== 429; i++) last = await call(null, '/auth/login', { mobile: '9822222222', password: 'not-it-123' });
    expect(last.status).toBe(429);
    expect(last.data).toMatchObject({ code: 'tooManyTries', error: STRINGS.err_tooManyTries.en });
    expect(serverErrorIn('hi', last.data)).toBe(STRINGS.err_tooManyTries.hi);
    // Up to ~20 password checks (bcrypt) in a row: under a full parallel run that can pass the 5 s default.
  }, 60_000);
});
