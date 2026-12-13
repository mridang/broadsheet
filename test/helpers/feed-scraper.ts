import type { FeedScraper } from '@/app/_api/feeds';
import type { Database } from '@/domain/db/client';
import type { Fetchable } from '@/domain/scraping/index';

/** What a test's scraper answers, for each call it receives. */
export interface ScraperAnswers {
  readonly discover?: (url: string) => string | undefined;
  readonly refresh?: (
    db: Database,
    source: Fetchable,
  ) => Promise<{ ok: boolean; n: number }>;
}

/** A scraper fake that records the sources it was asked to refresh. */
export interface RecordingScraper extends FeedScraper {
  /** The sources refreshed so far, in call order. */
  readonly refreshed: Fetchable[];
  /** Forgets the calls recorded so far. */
  clear(): void;
}

/**
 * A scraper that answers as the test says: discovery returns the address
 * itself unless told otherwise, and a refresh succeeds unless told otherwise.
 * An answer that throws makes the call reject, as the real scraper would.
 *
 * @param answers - how discovery and refresh answer; each defaults
 * @returns the fake, which implements the feed API's scraper port
 */
export function recordingScraper(
  answers: ScraperAnswers = {},
): RecordingScraper {
  const refreshed: Fetchable[] = [];
  return {
    refreshed,
    clear: () => {
      refreshed.length = 0;
    },
    discoverFeed: async (url) =>
      (answers.discover ?? ((address: string) => address))(url),
    refreshSource: async (db, _env, source) => {
      refreshed.push(source);
      return (answers.refresh ?? (async () => ({ ok: true, n: 0 })))(
        db,
        source,
      );
    },
  };
}
