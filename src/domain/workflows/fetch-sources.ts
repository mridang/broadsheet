/**
 * @packageDocumentation
 *
 * Fetching the sources that are due, one Workflow step each: a source is
 * retried on its own, so one slow or broken feed neither holds up nor reruns
 * the others. A source that still fails after its retries has the failure
 * recorded on it, and the run moves on. A source whose answer was refused is
 * counted without retrying or recording it again.
 */

import { FETCH_STEP } from '@/domain/modules/cadence';
import type { SourcesService } from '@/domain/modules/sources';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { WorkflowStep } from 'cloudflare:workers';

/** A source as the fetch needs it: its address and the validators of its last answer. */
export interface FetchableSource {
  readonly id: number;
  readonly url: string;
  readonly etag?: string | null;
  readonly last_modified?: string | null;
  readonly last_fetched_at?: string | null;
}

/** The outcome of one fetch: the stories written, and why it failed for good, if it did. */
export interface FetchOutcome {
  readonly articles: number;
  readonly failed?: string;
}

/** Fetches one source into today's edition, and backfills the recent days. */
export interface SourceScraper {
  /** Fetch one source into the edition, recording the outcome on the source. */
  scrape(source: FetchableSource, edition: string): Promise<FetchOutcome>;
  /** Write the recent days of the feeds that are back-filled from history. */
  backfill(days: number): Promise<void>;
  /** The message recorded on a source whose fetch failed with no reason of its own. */
  readonly fallbackError: string;
}

/** The totals of a fetch of the due sources. */
export interface SourceTotals {
  readonly sources: number;
  readonly ok: number;
  readonly articles: number;
}

/** Fetches the sources that are due, each as its own step. */
export class FetchSources {
  /**
   * @param feeds - the sources that are due for a fetch
   * @param sources - records the failure of a source
   */
  constructor(
    readonly feeds: FeedsReadModel,
    readonly sources: SourcesService,
  ) {}

  /**
   * Fetch every source that is due, one step each, and total what came back.
   *
   * @param step - the Workflow step runner
   * @param scraper - fetches one source
   * @param edition - the day of the edition the stories are written to
   * @returns how many sources were due, how many fetched, and the stories written
   */
  async run(
    step: WorkflowStep,
    scraper: SourceScraper,
    edition: string,
  ): Promise<SourceTotals> {
    const sources = await step.do('list sources', async () => {
      const due = await this.feeds.dueSources();
      return due.map(
        ({
          id,
          url,
          etag,
          last_modified,
          last_fetched_at,
        }): FetchableSource => ({
          id,
          url,
          etag,
          last_modified,
          last_fetched_at,
        }),
      );
    });
    const { ok, articles } = await sources.reduce(
      async (previous, source) => {
        const totals = await previous;
        try {
          const result = await step.do(
            `fetch source ${source.id}`,
            FETCH_STEP,
            async () => scraper.scrape(source, edition),
          );
          return {
            ok: totals.ok + (result.failed ? 0 : 1),
            articles: totals.articles + result.articles,
          };
        } catch (error) {
          await step.do(`record failure of source ${source.id}`, async () => {
            await this.sources.recordFetch(
              source.id,
              error instanceof Error ? error.message : scraper.fallbackError,
            );
          });
          return totals;
        }
      },
      Promise.resolve({ ok: 0, articles: 0 }),
    );
    return { sources: sources.length, ok, articles };
  }
}
