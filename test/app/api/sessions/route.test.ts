import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';

import { SESSION_COOKIE } from '@/domain/auth/app';
import {
  appRequest,
  fakeCookies,
  jar,
  sessionCookieFor,
  SESSION_SECRET,
} from '../../../domain/auth/auth-test-kit';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import type { DatabaseSync } from 'node:sqlite';

// eslint-disable-next-line tslop/no-module-mocking -- the route reads the request cookies through next/headers, so the test replaces it; injecting them would change the route's public API
jest.unstable_mockModule('next/headers', () => ({
  cookies: fakeCookies,
  headers: async () => {
    const cookie = Array.from(jar, ([name, value]) => `${name}=${value}`).join(
      '; ',
    );
    return new Headers(cookie ? { cookie } : {});
  },
}));

const { DELETE } = await import('@/app/api/sessions/route');
const { getCurrentUser } = await import('@/domain/session');

let restore: () => void;
let raw: DatabaseSync;

beforeEach(() => {
  jar.clear();
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  raw
    .prepare(
      "INSERT INTO users (id, google_sub, email, session_epoch) VALUES (1, 'g1', 'a@b.com', 0), (2, 'g2', 'b@b.com', 0)",
    )
    .run();
  restore = installCloudflareContext(made.d1, {
    SESSION_SECRET,
    GOOGLE_OAUTH_CLIENT_ID: 'client-id',
    GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
  });
});

afterEach(() => restore());

/** The session rows of an account, by its app id. */
const sessionsOf = (id: number) =>
  raw.prepare('SELECT id FROM session WHERE user_id = ?').all(`app-user-${id}`);

/** Sign this browser in as person `id`. */
async function signIn(id = 1): Promise<void> {
  const cookie = await sessionCookieFor({ id });
  jar.set(SESSION_COOKIE, cookie.slice(`${SESSION_COOKIE}=`.length));
}

describe('DELETE /api/sessions', () => {
  it('answers 401 when nobody is signed in', async () => {
    const res = await DELETE(appRequest('DELETE', '/api/sessions'));
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
  });

  it('answers 403 for a request from another site, and ends nothing', async () => {
    await signIn();
    const res = await DELETE(
      appRequest('DELETE', '/api/sessions', {
        headers: { 'sec-fetch-site': 'cross-site' },
      }),
    );
    expect(res.status).toBe(403);
    expect(sessionsOf(1)).toHaveLength(1);
  });

  it('answers 403 before saying anything about who is signed in', async () => {
    const res = await DELETE(
      appRequest('DELETE', '/api/sessions', {
        headers: { 'sec-fetch-site': 'cross-site' },
      }),
    );
    expect(res.status).toBe(403);
  });

  it('ends every session of the account, clears this cookie and answers 204', async () => {
    await signIn();
    const res = await DELETE(appRequest('DELETE', '/api/sessions'));
    expect(res.status).toBe(204);
    expect(sessionsOf(1)).toHaveLength(0);
    expect(res.headers.get('set-cookie')).toContain(`${SESSION_COOKIE}=;`);
  });

  it('ends the session of another device too: its cookie stops working', async () => {
    await signIn();
    const otherDevice = await sessionCookieFor({ id: 1 });
    expect(await getCurrentUser()).not.toBeNull();
    await DELETE(appRequest('DELETE', '/api/sessions'));
    expect(sessionsOf(1)).toHaveLength(0);
    expect(otherDevice).toContain(SESSION_COOKIE);
    expect(await getCurrentUser()).toBeNull();
  });

  it("leaves other people's sessions alone", async () => {
    await signIn();
    await sessionCookieFor({ id: 2 });
    await DELETE(appRequest('DELETE', '/api/sessions'));
    expect(sessionsOf(2)).toHaveLength(1);
  });

  it('lets the person sign in again afterwards', async () => {
    await signIn();
    await DELETE(appRequest('DELETE', '/api/sessions'));
    await signIn();
    expect(await getCurrentUser()).not.toBeNull();
  });

  it('answers 401 for a session that had already been ended', async () => {
    await signIn();
    await DELETE(appRequest('DELETE', '/api/sessions'));
    const res = await DELETE(appRequest('DELETE', '/api/sessions'));
    expect(res.status).toBe(401);
  });
});
