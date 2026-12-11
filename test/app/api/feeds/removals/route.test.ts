import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { SESSION_COOKIE } from '@/domain/auth/app';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import {
  SESSION_SECRET,
  tokenFor,
} from '../../../../domain/auth/auth-test-kit';
import type { Data } from '@/domain/services';
import type { Database } from '@/domain/db/client';

const { POST } = await import('@/app/api/feeds/removals/route');

let restore: () => void;
let db: Database;
let repo: Data;
let mine: number;
let theirs: number;
let auth: Record<string, string>;

async function cookieFor(uid: number): Promise<Record<string, string>> {
  return {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: uid })}`,
  };
}

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  db = createDatabase(made.d1);
  repo = dataServices(db);
  mine = (await repo.models.feeds.addFeed(7, 'https://a.test/f'))!.id;
  theirs = (await repo.models.feeds.addFeed(8, 'https://b.test/f'))!.id;
  auth = await cookieFor(7);
});

afterEach(() => restore());

const post = async (body: string, headers = {}) =>
  POST(
    new Request('https://app.test/api/feeds/removals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth, ...headers },
      body,
    }),
  );

const errors = async (res: Response) => {
  const body = await res.json<{ errors: string[] }>();
  return body.errors;
};

describe('POST /api/feeds/removals', () => {
  it('unfollows the caller’s feeds, skipping others’, and counts them', async () => {
    const res = await post(
      JSON.stringify({ feed_ids: [String(mine), String(theirs)] }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ removed: 1 });
    expect(await repo.models.feeds.listFeeds(7)).toEqual([]);
    expect(await repo.models.feeds.listFeeds(8)).toHaveLength(1);
  });

  it.each([
    [{}, 'feed_ids: a list of 1 to 500 feed ids.'],
    [{ feed_ids: ['0'] }, 'feed_ids: a list of 1 to 500 feed ids.'],
    [
      {
        feed_ids: Array.from({ length: 501 }, (_, index) => String(index + 1)),
      },
      'feed_ids: a list of 1 to 500 feed ids.',
    ],
    [{ feed_ids: ['1'], all: true }, 'all: not a member of a removal.'],
  ])('answers 400 as a problem for %j', async (body, error) => {
    const res = await post(JSON.stringify(body));
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    expect(await errors(res)).toEqual([error]);
  });

  it('answers 415 for a body that is not JSON', async () => {
    const res = await post('x', { 'Content-Type': 'text/plain' });
    expect(res.status).toBe(415);
  });

  it('answers 401 when nobody is signed in, removing nothing', async () => {
    auth = {};
    const res = await post(JSON.stringify({ feed_ids: [String(mine)] }));
    expect(res.status).toBe(401);
    expect(await repo.models.feeds.listFeeds(7)).toHaveLength(1);
  });
});
