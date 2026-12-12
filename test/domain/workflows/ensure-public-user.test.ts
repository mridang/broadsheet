import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { IdentityRepository, IdentityService } from '@/domain/modules/identity';
import {
  EnsurePublicUser,
  FeedsReadModel,
  WarmFeeds,
} from '@/domain/workflows';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { FeedRefresh } from '@/domain/workflows';
import type { Database } from '@/domain/db/client';

/** A scrape port that records each source it is asked to fetch, in order. */
function recordingScrape() {
  const fetched: string[] = [];
  const scrape: FeedRefresh = {
    refresh: async (source) => {
      fetched.push(source.url);
      return { ok: true, n: 0 };
    },
  };
  return { fetched, scrape };
}

describe('EnsurePublicUser', () => {
  let db: Database;
  let identity: IdentityService;
  let feeds: FeedsReadModel;

  beforeEach(() => {
    db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    identity = new IdentityService(new IdentityRepository(db));
    feeds = new FeedsReadModel(db);
  });

  it('makes the hidden person once, and returns the same id after', async () => {
    const { scrape } = recordingScrape();
    const ensure = new EnsurePublicUser(identity, feeds, new WarmFeeds(scrape));
    const first = await ensure.run();
    expect(await ensure.run()).toBe(first);
  });

  it('gives the hidden person the public feeds, and warms them only once', async () => {
    const { fetched, scrape } = recordingScrape();
    const ensure = new EnsurePublicUser(identity, feeds, new WarmFeeds(scrape));
    const id = await ensure.run();
    await ensure.run();
    const listed = await feeds.listFeeds(id);
    expect(listed.map((f) => f.title)).toEqual([
      'Hacker News',
      'HN — Best of the Week',
    ]);
    expect(fetched).toEqual([
      'https://hnrss.org/frontpage',
      'https://hnrss.org/best',
    ]);
  });
});
