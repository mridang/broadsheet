import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { SESSION_COOKIE } from '@/domain/auth/app';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { SESSION_SECRET, tokenFor } from '../../../domain/auth/auth-test-kit';
import type { Database } from '@/domain/db/client';

const { POST } = await import('@/app/api/editions/route');

let restore: () => void;
let db: Database;
/** The Cookie header of the signed-in caller; empty for a signed-out one. */
interface CallerCookie {
  [name: string]: string;
}
let auth: CallerCookie;
let theirs: number;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  db = createDatabase(made.d1);
  const section = await dataServices(db).subscriptions.addSection(8, 'Theirs');
  theirs = section.id;
  auth = {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: 7 })}`,
  };
});

afterEach(() => restore());

const post = async (body: string, headers = {}) =>
  POST(
    new Request('https://app.test/api/editions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth, ...headers },
      body,
    }),
  );

const editions = async () => dataServices(db).editions.listCustomEditions(7);

describe('POST /api/editions', () => {
  it('answers 201 with the new edition and where to find it', async () => {
    const section = await dataServices(db).subscriptions.addSection(7, 'Tech');
    const mine = section.id;
    const res = await post(
      JSON.stringify({
        name: 'Weekend',
        section_ids: [String(mine)],
        query: 'rust',
      }),
    );
    expect(res.status).toBe(201);
    const edition = await res.json<{ id: string }>();
    expect(edition).toMatchObject({
      name: 'Weekend',
      section_ids: [String(mine)],
      query: 'rust',
    });
    expect(res.headers.get('location')).toBe(
      `https://app.test/api/editions/${edition.id}`,
    );
  });

  it('answers 400 as a problem naming the missing name', async () => {
    const res = await post('{}');
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    const { errors } = await res.json<{ errors: string[] }>();
    expect(errors).toEqual(['name: required.']);
  });

  it('answers 400 for a section that is not the caller’s, storing nothing', async () => {
    const res = await post(
      JSON.stringify({ name: 'Spy', section_ids: [String(theirs)] }),
    );
    expect(res.status).toBe(400);
    const { errors } = await res.json<{ errors: string[] }>();
    expect(errors).toEqual([`section_ids: no section ${theirs}.`]);
    expect(await editions()).toHaveLength(0);
  });

  it('answers 415 for a body that is not JSON', async () => {
    const res = await post('name=x', { 'Content-Type': 'text/plain' });
    expect(res.status).toBe(415);
  });

  it('answers 401 when nobody is signed in, storing nothing', async () => {
    auth = {};
    const res = await post('{"name":"Weekend"}');
    expect(res.status).toBe(401);
    expect(await editions()).toHaveLength(0);
  });
});
