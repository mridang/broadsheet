import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { SharesRepository, SharesService } from '@/domain/modules/shares';
import { SharedStoriesReadModel } from '@/domain/workflows/read-models/shares';
import { SESSION_COOKIE } from '@/domain/auth/app';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../helpers/db/sqlite-d1';
import { SESSION_SECRET, tokenFor } from '../../../domain/auth/auth-test-kit';
import type { Database } from '@/domain/db/client';

const { GET } = await import('@/app/api/shares/route');

let restore: () => void;
let db: Database;
let story: number;
let auth: Record<string, string>;

async function cookieFor(uid: number): Promise<Record<string, string>> {
  return {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: uid })}`,
  };
}

/** Two people; person 7 follows a source with one story. */
beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  db = createDatabase(made.d1);
  const repo = dataServices(db);
  const { source_id } = (await repo.models.feeds.addFeed(
    7,
    'https://a.test/f',
  ))!;
  await repo.models.reading.writeEdition(source_id, '2026-10-20', [
    {
      url: 'https://x/1',
      title: 'One',
      source: 'x',
      favicon: '',
      summary: '',
      image: '',
      published_at: '',
      points: 0,
    },
  ]);
  const articles = await repo.articles.sourceArticles(source_id, '2026-10-20');
  story = articles[0]!.id;
  auth = await cookieFor(7);
});

afterEach(() => restore());

const list = async (query = '') =>
  GET(new Request(`https://app.test/api/shares${query}`, { headers: auth }), {
    params: Promise.resolve({}),
  });

describe('GET /api/shares', () => {
  beforeEach(async () => {
    await new SharesService(new SharesRepository(db), {
      stories: new SharedStoriesReadModel(db),
    }).share(7, story, 'Good');
  });

  it('lists everyone’s shares to anyone signed in', async () => {
    auth = await cookieFor(8);
    const res = await list();
    const body = await res.json<{ items: unknown[] }>();
    expect(body.items).toEqual([
      expect.objectContaining({ comments: 'Good', sharer: { id: '7' } }),
    ]);
  });

  it('lists only the people named', async () => {
    const res = await list('?user_id=8');
    const body = await res.json<{
      items: unknown[];
    }>();
    expect(body.items).toEqual([]);
  });

  it('pages newest first with a cursor', async () => {
    await new SharesService(new SharesRepository(db), {
      stories: new SharedStoriesReadModel(db),
    }).share(8, story, 'Later');
    const firstRes = await list('?limit=1');
    const first = await firstRes.json<{
      next: string;
      items: { comments: string }[];
    }>();
    const cursor = new URL(first.next).searchParams.get('cursor');
    const secondRes = await list(`?limit=1&cursor=${cursor}`);
    const second = await secondRes.json<{
      next?: string;
      items: { comments: string }[];
    }>();
    expect([first.items[0]!.comments, second.items[0]!.comments]).toEqual([
      'Later',
      'Good',
    ]);
    expect(second.next).toBeUndefined();
  });

  it.each(['?user_id=x', '?limit=0', '?cursor=nope'])(
    'answers 400 as a problem for %s',
    async (query) => {
      const res = await list(query);
      expect(res.status).toBe(400);
      expect(res.headers.get('content-type')).toBe('application/problem+json');
    },
  );

  it('answers 401 when nobody is signed in', async () => {
    auth = {};
    const res = await list();
    expect(res.status).toBe(401);
  });
});
