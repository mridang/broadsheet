/**
 * @packageDocumentation
 *
 * Warming feeds in the background: once a person's first feeds are added, each
 * one is fetched once so their stories are there when the page first opens.
 * The fetch itself is the scrape pipeline, which this workflow reaches through
 * a port so that the scrape, which builds the data services, is not imported
 * back into them.
 */

import { runtime } from '@/lib/cloudflare';
import type { Feed } from '@/domain/modules/subscriptions';

/** The one thing warming needs from the scrape pipeline: fetch one source. */
export interface FeedRefresh {
  /**
   * Fetch a source once.
   *
   * @param source - the source's id and address
   * @returns whether the fetch worked and how many stories it stored; a
   * failure rejects
   */
  refresh(source: {
    readonly id: number;
    readonly url: string;
  }): Promise<{ readonly ok: boolean; readonly n: number }>;
}

/** Fetches newly added feeds in the background, so the response does not wait. */
export class WarmFeeds {
  /**
   * @param scrape - the scrape pipeline that fetches each source
   */
  constructor(readonly scrape: FeedRefresh) {}

  /**
   * Fetch every feed in the background. A failed fetch is ignored, so one bad
   * feed does not stop the others, and the caller never waits for them. Does
   * nothing when the list is empty.
   *
   * @param feeds - the feeds that were just added
   */
  run(feeds: readonly Feed[]): void {
    if (feeds.length === 0) {
      return;
    }
    runtime.runInBackground(
      Promise.all(
        feeds.map(async (f) =>
          this.scrape
            .refresh({ id: f.source_id, url: f.url })
            .catch(() => undefined),
        ),
      ),
    );
  }
}
