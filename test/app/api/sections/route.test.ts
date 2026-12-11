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

const ANSWERS_400_NAMING_PARENT_ID_PATTERN = /^parent_id:/u;

const { POST } = await import('@/app/api/sections/route');

let restore: () => void;
let db: Database;
/** The Cookie header of the signed-in caller; empty for a signed-out one. */
interface CallerCookie {
  [name: string]: string;
}
let auth: CallerCookie;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0)',
    )
    .run('g7', 'a@b.com');
  db = createDatabase(made.d1);
  auth = {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: 7 })}`,
  };
});

afterEach(() => restore());

const post = async (body: string, headers = {}) =>
  POST(
    new Request('https://app.test/api/sections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth, ...headers },
      body,
    }),
  );

describe('POST /api/sections', () => {
  it('answers 201 with the new section and where to find it', async () => {
    const res = await post(JSON.stringify({ name: 'Tech' }));
    expect(res.status).toBe(201);
    const section = await res.json<{ id: string }>();
    expect(section).toMatchObject({ name: 'Tech', position: 0 });
    expect(res.headers.get('location')).toBe(
      `https://app.test/api/sections/${section.id}`,
    );
    expect(await dataServices(db).subscriptions.listSections(7)).toHaveLength(
      1,
    );
  });

  it('nests a new section under one of the caller’s sections', async () => {
    const parent = await dataServices(db).subscriptions.addSection(7, 'Tech');
    const res = await post(
      JSON.stringify({ name: 'AI', parent_id: String(parent.id) }),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({ parent_id: String(parent.id) });
  });

  it('answers 400 naming parent_id for a parent that is not the caller’s', async () => {
    const res = await post(JSON.stringify({ name: 'AI', parent_id: '999' }));
    expect(res.status).toBe(400);
    const { errors } = await res.json<{ errors: string[] }>();
    expect(errors[0]).toMatch(ANSWERS_400_NAMING_PARENT_ID_PATTERN);
    expect(await dataServices(db).subscriptions.listSections(7)).toHaveLength(
      0,
    );
  });

  it('adds a section with its icon and days in one go', async () => {
    const res = await post(
      JSON.stringify({
        name: 'Lab',
        icon: { type: 'emoji', data: '🧪' },
        auto_mark_read_days: 7,
      }),
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      icon: { type: 'emoji', data: '🧪' },
      auto_mark_read_days: 7,
    });
  });

  it('answers 400 as a problem naming the missing name', async () => {
    const res = await post('{}');
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    const { errors } = await res.json<{ errors: string[] }>();
    expect(errors).toEqual(['name: required.']);
  });

  it('answers 415 for a body that is not JSON', async () => {
    const res = await post('name=x', { 'Content-Type': 'text/plain' });
    expect(res.status).toBe(415);
  });

  it('answers 401 when nobody is signed in, storing nothing', async () => {
    auth = {};
    const res = await post('{"name":"Tech"}');
    expect(res.status).toBe(401);
    expect(await dataServices(db).subscriptions.listSections(7)).toHaveLength(
      0,
    );
  });
});
