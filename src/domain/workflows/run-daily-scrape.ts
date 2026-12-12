/**
 * @packageDocumentation
 *
 * The daily pipeline, as a Workflow run: fetch the sources, cluster the
 * edition's near-duplicates, tell each reader with notifying feeds about the new
 * stories, back-fill the recent Hacker News editions, then lay out each reader's
 * issue and each custom edition. A fetch-only run stops after the fetch, which
 * is what the five-minute runs do. Every step is named so a replayed run finds
 * the same step again, and the edition is the day the run was started.
 */

import { AI_STEP } from '@/domain/modules/cadence';
import { logInfo } from '@/utils/log';
import type { ClusterArticles } from '@/domain/workflows/cluster-articles';
import type {
  FetchSources,
  SourceScraper,
  SourceTotals,
} from '@/domain/workflows/fetch-sources';
import type { LayOutIssues } from '@/domain/workflows/lay-out-issues';
import type { NotifyReaders } from '@/domain/workflows/notify-readers';
import type { WorkflowStep } from 'cloudflare:workers';

/** How many recent days of the Hacker News feeds the daily run back-fills. */
const BACKFILL_DAYS = 7;

/** Runs the daily pipeline, or only the fetch of the due sources. */
export class RunDailyScrape {
  /**
   * @param fetch - fetches the sources that are due
   * @param clusters - clusters the edition's near-duplicate stories
   * @param notify - tells readers about the new stories
   * @param layOut - lays out the issues and announces them
   */
  constructor(
    readonly fetch: FetchSources,
    readonly clusters: ClusterArticles,
    readonly notify: NotifyReaders,
    readonly layOut: LayOutIssues,
  ) {}

  /**
   * Run the pipeline for `edition`, or only the fetch when `fetchOnly` is set.
   *
   * @param step - the Workflow step runner
   * @param env - the bindings the steps use
   * @param scraper - fetches a source and back-fills the recent days
   * @param edition - the day of the edition, YYYY-MM-DD
   * @param fetchOnly - stop after the fetch of the due sources
   * @returns the sources due, how many fetched, and the stories written
   */
  async run(
    step: WorkflowStep,
    env: CloudflareEnv,
    scraper: SourceScraper,
    edition: string,
    fetchOnly: boolean,
  ): Promise<SourceTotals> {
    const totals = await this.fetch.run(step, scraper, edition);
    if (fetchOnly) {
      logInfo({
        event: 'fetch.completed',
        edition,
        sources: totals.sources,
        ok: totals.ok,
        articles: totals.articles,
      });
      return totals;
    }
    const clustered = await step.do('cluster edition', AI_STEP, async () =>
      this.clusters.run(edition, env),
    );
    await this.notify.run(step, env, edition);
    await step.do('backfill recent editions', async () => {
      await scraper.backfill(BACKFILL_DAYS);
    });
    const issues = await this.layOut.run(step, env, edition);
    logInfo({
      event: 'scrape.completed',
      edition,
      sources: totals.sources,
      ok: totals.ok,
      articles: totals.articles,
      clusters: clustered.clusters,
      issues,
    });
    return totals;
  }
}
