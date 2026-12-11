import { jest } from '@jest/globals';
import { NextRequest } from 'next/server';

import { createDatabase } from '@/domain/db/client';
import { session, user } from '@/domain/auth/schema';
import { SESSION_COOKIE } from '@/domain/auth/app';
import { runtime } from '@/lib/cloudflare';
import { installCloudflareContext } from '../../helpers/db/sqlite-d1';

export const SESSION_SECRET = 'test-session-secret-value-0123456789';

export const jar = new Map<string, string>();

export const fakeCookies = async () => ({
  get: (name: string) => {
    const value = jar.get(name);
    return value === undefined ? undefined : { name, value };
  },
});

const DEFAULT_TEST_ENV = {
  SESSION_SECRET,
  GOOGLE_OAUTH_CLIENT_ID: 'client-id',
  GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
};

export function installEnv(
  env: Readonly<Record<string, unknown>> = DEFAULT_TEST_ENV,
): () => void {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-type-assertion -- these tests never touch the database; an empty object stands in for the binding, so any use of it fails loudly
  return installCloudflareContext({} as D1Database, env);
}

/** Signs a value the way Better Auth signs its cookies: HMAC-SHA256, base64, then URL-encoded. */
async function signed(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(value),
  );
  const base64 = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return encodeURIComponent(`${value}.${base64}`);
}

/**
 * A signed session cookie value for a person, with a session row in the test
 * database. The person must already exist in `users`.
 */
export async function tokenFor(
  person: Readonly<{ id: number; email?: string }>,
  options: Readonly<{ exp?: number; secret?: string }> = {},
): Promise<string> {
  const db = createDatabase(
    (runtime.env() as unknown as { DB: D1Database }).DB,
  );
  const authUserId = `app-user-${person.id}`;
  const now = new Date();
  await db
    .insert(user)
    .values({
      id: authUserId,
      name: 'Test person',
      email: person.email ?? `person-${person.id}@auth.test`,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
      appUserId: person.id,
    })
    .onConflictDoNothing();
  const token = crypto.randomUUID();
  const expiresAt = options.exp
    ? new Date(options.exp * 1000)
    : new Date(now.getTime() + 24 * 60 * 60 * 1000);
  await db.insert(session).values({
    id: crypto.randomUUID(),
    token,
    userId: authUserId,
    expiresAt,
    createdAt: now,
    updatedAt: now,
  });
  return signed(token, options.secret ?? SESSION_SECRET);
}

/** The session cookie header value for a person. */
export async function sessionCookieFor(
  person: Readonly<{ id: number; email?: string }>,
  options: Readonly<{ exp?: number; secret?: string }> = {},
): Promise<string> {
  return `${SESSION_COOKIE}=${await tokenFor(person, options)}`;
}

export function appRequest(
  method: string,
  path: string,
  init: Readonly<{ headers?: Record<string, string> }> = {},
): NextRequest {
  const cookie = Array.from(jar, ([name, value]) => `${name}=${value}`).join(
    '; ',
  );
  return new NextRequest(`https://app.test${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...init.headers },
  });
}

export function answerFetch(
  answers: Readonly<Record<string, (init?: RequestInit) => Response>>,
): string[] {
  const requested: string[] = [];
  jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    requested.push(`${init?.method ?? 'GET'} ${url}`);
    const key = Object.keys(answers).find((prefix) => url.startsWith(prefix));
    if (!key) {
      throw new Error(`Unexpected request in a test: ${url}`);
    }
    return answers[key]!(init);
  });
  return requested;
}
