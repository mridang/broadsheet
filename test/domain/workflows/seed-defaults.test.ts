import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { IdentityRepository, IdentityService } from '@/domain/modules/identity';
import { FeedsReadModel, SeedDefaults, WarmFeeds } from '@/domain/workflows';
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

describe('SeedDefaults', () => {
  let db: Database;
  let feeds: FeedsReadModel;
  let userId: number;

  beforeEach(async () => {
    db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    feeds = new FeedsReadModel(db);
    const identity = new IdentityService(new IdentityRepository(db));
    const user = await identity.upsertUser({ sub: 'g', email: 'a@b.c' });
    userId = user.id;
  });

  it('gives a new person the default feeds, in order', async () => {
    const { scrape } = recordingScrape();
    await new SeedDefaults(feeds, new WarmFeeds(scrape)).run(userId);
    const listed = await feeds.listFeeds(userId);
    expect(listed.map((f) => f.title)).toEqual([
      'Hacker News',
      'Simon Willison',
      'Julia Evans',
    ]);
  });

  it('warms the default feeds it added', async () => {
    const { fetched, scrape } = recordingScrape();
    await new SeedDefaults(feeds, new WarmFeeds(scrape)).run(userId);
    expect(fetched).toEqual([
      'https://hnrss.org/frontpage',
      'https://simonwillison.net/atom/everything/',
      'https://jvns.ca/atom.xml',
    ]);
  });

  it('leaves a person who already follows a feed as they are', async () => {
    await feeds.addFeed(userId, 'https://mine.test/rss', 'Mine');
    const { fetched, scrape } = recordingScrape();
    await new SeedDefaults(feeds, new WarmFeeds(scrape)).run(userId);
    const listed = await feeds.listFeeds(userId);
    expect(listed.map((f) => f.title)).toEqual(['Mine']);
    expect(fetched).toEqual([]);
  });
});
