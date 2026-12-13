import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { SESSION_COOKIE } from '@/domain/auth/app';
import { createFeedRefreshes } from '@/app/_api/feeds';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import { recordingScraper } from '../../../../helpers/feed-scraper';
import {
  SESSION_SECRET,
  tokenFor,
} from '../../../../domain/auth/auth-test-kit';
import type { Database } from '@/domain/db/client';

const collator = new Intl.Collator();

const addFeed = async (d: Database, u: number, url: string, t?: string) =>
  dataServices(d).models.feeds.addFeed(u, url, t);

/** What each refresh does, by feed address. */
const outcome = new Map<string, 'ok' | 'empty' | 'throws'>();
const scraper = recordingScraper({
  refresh: async (_db, source) => {
    const how = outcome.get(source.url) ?? 'ok';
    if (how === 'throws') {
      throw new Error('boom');
    }
    return { ok: how === 'ok', n: 0 };
  },
});
const { POST } = createFeedRefreshes(undefined, scraper).handlers();

let restore: () => void;
/** The Cookie header the browser sends; empty for a signed-out caller. */
/** The Cookie header of the signed-in caller; empty for a signed-out one. */
interface CallerCookie {
  [name: string]: string;
}
let auth: CallerCookie;

/** A Cookie header carrying a signed session for `uid`. */
async function cookieFor(uid: number): Promise<Record<string, string>> {
  return {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: uid })}`,
  };
}

beforeEach(async () => {
  outcome.clear();
  scraper.clear();
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  const db = createDatabase(made.d1);
  await addFeed(db, 7, 'https://a.test/1');
  await addFeed(db, 7, 'https://a.test/2');
  await addFeed(db, 8, 'https://a.test/other');
  auth = await cookieFor(7);
});

afterEach(() => restore());

const refresh = async () =>
  POST(
    new Request('https://app.test/api/feeds/refreshes', {
      method: 'POST',
      headers: { ...auth },
    }),
  );

describe('POST /api/feeds/refreshes', () => {
  it('refreshes only the caller’s feeds and says how it went', async () => {
    const res = await refresh();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ feeds: 2, refreshed: 2, failed: 0 });
    expect(
      scraper.refreshed
        .map((source) => source.url)
        .toSorted((a, b) => collator.compare(a, b)),
    ).toEqual(['https://a.test/1', 'https://a.test/2']);
  });

  it('counts a feed that gave nothing or threw as failed, without failing the rest', async () => {
    outcome.set('https://a.test/1', 'throws');
    outcome.set('https://a.test/2', 'empty');
    const res = await refresh();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ feeds: 2, refreshed: 0, failed: 2 });
  });

  it('answers 401 as a problem when nobody is signed in, refreshing nothing', async () => {
    auth = {};
    const res = await refresh();
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
    expect(scraper.refreshed).toHaveLength(0);
  });
});
