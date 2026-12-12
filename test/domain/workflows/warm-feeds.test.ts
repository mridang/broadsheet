import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { IdentityRepository, IdentityService } from '@/domain/modules/identity';
import { FeedsReadModel, WarmFeeds } from '@/domain/workflows';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { FeedRefresh } from '@/domain/workflows';
import type { Database } from '@/domain/db/client';

/** A scrape port that records each source it is asked to fetch, in order. */
function recordingScrape(failing: readonly string[] = []) {
  const fetched: string[] = [];
  const scrape: FeedRefresh = {
    refresh: async (source) => {
      fetched.push(source.url);
      if (failing.includes(source.url)) {
        throw new Error('the feed is down');
      }
      return { ok: true, n: 0 };
    },
  };
  return { fetched, scrape };
}

describe('WarmFeeds', () => {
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

  it('fetches each feed in the order it was given', async () => {
    const first = await feeds.addFeed(userId, 'https://a.test/rss');
    const second = await feeds.addFeed(userId, 'https://b.test/rss');
    const { fetched, scrape } = recordingScrape();
    new WarmFeeds(scrape).run([first!, second!]);
    expect(fetched).toEqual(['https://a.test/rss', 'https://b.test/rss']);
  });

  it('keeps fetching the other feeds when one of them fails', async () => {
    const broken = await feeds.addFeed(userId, 'https://a.test/rss');
    const working = await feeds.addFeed(userId, 'https://b.test/rss');
    const { fetched, scrape } = recordingScrape(['https://a.test/rss']);
    expect(() => new WarmFeeds(scrape).run([broken!, working!])).not.toThrow();
    expect(fetched).toEqual(['https://a.test/rss', 'https://b.test/rss']);
  });

  it('fetches nothing when there are no feeds', () => {
    const { fetched, scrape } = recordingScrape();
    new WarmFeeds(scrape).run([]);
    expect(fetched).toEqual([]);
  });
});
