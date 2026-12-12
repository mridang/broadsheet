/**
 * @packageDocumentation
 *
 * Giving a person who has just been made their starting feeds. Only a person
 * with no feeds at all gets them, so a person who already follows something
 * keeps exactly what they chose. The feeds are warmed in the background
 * afterwards.
 */

import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { WarmFeeds } from '@/domain/workflows/warm-feeds';
import type { Feed } from '@/domain/modules/subscriptions';

const DEFAULT_FEEDS: readonly (readonly [string, string])[] = [
  ['https://hnrss.org/frontpage', 'Hacker News'],
  ['https://simonwillison.net/atom/everything/', 'Simon Willison'],
  ['https://jvns.ca/atom.xml', 'Julia Evans'],
];

/** Gives a new person the default feeds and warms them. */
export class SeedDefaults {
  /**
   * @param feeds - the feeds reads and writes
   * @param warm - the background fetch of the feeds that were added
   */
  constructor(
    readonly feeds: FeedsReadModel,
    readonly warm: WarmFeeds,
  ) {}

  /**
   * Add the default feeds for a person who has none yet, in order, then warm
   * the ones that were added. Does nothing when the person already follows a
   * feed.
   *
   * @param userId - the person to give the feeds to
   */
  async run(userId: number): Promise<void> {
    const existing = await this.feeds.listFeeds(userId);
    if (existing.length > 0) {
      return;
    }
    const added = await DEFAULT_FEEDS.reduce<Promise<Feed[]>>(
      async (previous, [url, title]) => {
        const list = await previous;
        const feed = await this.feeds.addFeed(userId, url, title);
        return feed ? [...list, feed] : list;
      },
      Promise.resolve([]),
    );
    this.warm.run(added);
  }
}
