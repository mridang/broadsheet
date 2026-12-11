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

const { POST } = await import('@/app/api/feeds/moves/route');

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
    new Request('https://app.test/api/feeds/moves', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...auth, ...headers },
      body,
    }),
  );

const errors = async (res: Response) => {
  const body = await res.json<{ errors: string[] }>();
  return body.errors;
};

describe('POST /api/feeds/moves', () => {
  it('files the caller’s feeds under the section, skipping others’, and counts them', async () => {
    const section = await repo.subscriptions.addSection(7, 'Tech');
    const res = await post(
      JSON.stringify({
        feed_ids: [String(mine), String(theirs)],
        section_id: String(section.id),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ moved: 1 });
    const mineFeed = await repo.models.feeds.getFeed(7, mine);
    expect(mineFeed?.section_id).toBe(section.id);
    const theirFeed = await repo.models.feeds.getFeed(8, theirs);
    expect(theirFeed?.section_id).toBeNull();
  });

  it('takes feeds out of every section with a null section', async () => {
    const section = await repo.subscriptions.addSection(7, 'Tech');
    await repo.models.feeds.updateFeed(7, mine, { section_id: section.id });
    await post(JSON.stringify({ feed_ids: [String(mine)], section_id: null }));
    const moved = await repo.models.feeds.getFeed(7, mine);
    expect(moved?.section_id).toBeNull();
  });

  it('answers 400 naming section_id for another person’s section', async () => {
    const section = await repo.subscriptions.addSection(8, 'Theirs');
    const res = await post(
      JSON.stringify({
        feed_ids: [String(mine)],
        section_id: String(section.id),
      }),
    );
    expect(res.status).toBe(400);
    expect(await errors(res)).toEqual(['section_id: no such section.']);
  });

  it.each([
    [
      { feed_ids: [], section_id: null },
      'feed_ids: a list of 1 to 500 feed ids.',
    ],
    [
      { feed_ids: [1], section_id: null },
      'feed_ids: a list of 1 to 500 feed ids.',
    ],
    [{ feed_ids: ['1'] }, 'section_id: a section id, or null for none.'],
    [
      { feed_ids: ['1'], section_id: null, to: 'x' },
      'to: not a member of a move.',
    ],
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

  it('answers 401 when nobody is signed in, moving nothing', async () => {
    auth = {};
    const section = await repo.subscriptions.addSection(7, 'Tech');
    const res = await post(
      JSON.stringify({
        feed_ids: [String(mine)],
        section_id: String(section.id),
      }),
    );
    expect(res.status).toBe(401);
    const moved = await repo.models.feeds.getFeed(7, mine);
    expect(moved?.section_id).toBeNull();
  });
});
