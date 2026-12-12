/**
 * @packageDocumentation
 *
 * The logged-out edition is read through one hidden system person, whose feeds
 * are the public ones. This makes that person the first time it is needed, and
 * gives them their feeds the first time only, so every logged-out visitor sees
 * the same edition.
 */

import type { IdentityService } from '@/domain/modules/identity';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { WarmFeeds } from '@/domain/workflows/warm-feeds';
import type { Feed } from '@/domain/modules/subscriptions';

const PUBLIC_FEEDS: readonly (readonly [string, string])[] = [
  ['https://hnrss.org/frontpage', 'Hacker News'],
  ['https://hnrss.org/best', 'HN — Best of the Week'],
];

/** Finds or makes the hidden person behind the logged-out edition. */
export class EnsurePublicUser {
  /**
   * @param identity - the identity service that upserts the hidden person
   * @param feeds - the feeds reads and writes for that person
   * @param warm - the background fetch of the feeds that were added
   */
  constructor(
    readonly identity: IdentityService,
    readonly feeds: FeedsReadModel,
    readonly warm: WarmFeeds,
  ) {}

  /**
   * Make the hidden person if it does not exist, give it the public feeds
   * when it has none, and return its id. The person is upserted on every
   * call, so its name and address stay as they are defined here.
   *
   * @returns the hidden person's id
   */
  async run(): Promise<number> {
    const u = await this.identity.upsertUser({
      sub: '__public__',
      email: 'public',
      name: 'Hacker News',
      picture: '',
    });
    const existing = await this.feeds.listFeeds(u.id);
    if (existing.length === 0) {
      const added = await PUBLIC_FEEDS.reduce<Promise<Feed[]>>(
        async (previous, [url, title]) => {
          const list = await previous;
          const feed = await this.feeds.addFeed(u.id, url, title);
          return feed ? [...list, feed] : list;
        },
        Promise.resolve([]),
      );
      this.warm.run(added);
    }
    return u.id;
  }
}
