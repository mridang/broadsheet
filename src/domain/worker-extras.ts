/**
 * @packageDocumentation
 *
 * What this app adds to the Worker in `src/worker.ts`, which is the same in
 * every app: handlers besides `fetch` (a cron trigger's `scheduled`), and the
 * Workflow classes the Worker must export by name. This file is a thin adapter
 * and a documented exception to the module layout: it holds only the
 * Cloudflare entry points, and each one hands its work to a workflow in
 * `src/domain/workflows`, built by `dataServices`. The pieces that need the
 * Cloudflare runtime (the step runner, the bindings, the database handle) are
 * passed in here, so the workflows stay free of them.
 *
 * This app has a five-minute cron that starts the {@link DailyScrape} Workflow
 * (a fetch of the due sources, or at 06:00 UTC the whole pipeline), starts the
 * {@link BriefingRun} Workflow for briefings that came due, and runs large OPML
 * imports in the {@link FeedImportRun} Workflow.
 */

import { WorkflowEntrypoint } from 'cloudflare:workers';

import { purgeAuthData } from '@/domain/auth/purge';
import { createDatabase } from '@/domain/db/client';
import { IMPORT_CHUNK } from '@/domain/modules/imports';
import {
  FETCH_FAILED,
  backfillRecent,
  refreshSource,
  scrapeSource,
} from '@/domain/scraping/index';
import { dataServices } from '@/domain/services';
import { PurgeExpired, RunFeedImport } from '@/domain/workflows';
import { errorMessage, logError, logInfo } from '@/utils/log';
import type {
  DueBriefing,
  SourceScraper,
  SourceTotals,
} from '@/domain/workflows';
import type { WorkflowEvent, WorkflowStep } from 'cloudflare:workers';
import type { OpmlFeed } from '@/domain/api/opml';

/** What a daily run is asked to do: with `fetchOnly`, just the sources that are due. */
interface ScrapeParams {
  readonly fetchOnly?: boolean;
}

/**
 * The scrape, as a Workflow: the daily pipeline of {@link RunDailyScrape}, with
 * each source fetched as its own retried step. The edition is the day the run
 * was started, so a step replayed after midnight still writes the same day.
 */
export class DailyScrape extends WorkflowEntrypoint<
  CloudflareEnv,
  ScrapeParams | undefined
> {
  override async run(
    event: Readonly<WorkflowEvent<ScrapeParams | undefined>>,
    step: WorkflowStep,
  ): Promise<SourceTotals> {
    const db = createDatabase(this.env.DB);
    const edition = event.timestamp.toISOString().slice(0, 10);
    const scraper: SourceScraper = {
      fallbackError: FETCH_FAILED,
      scrape: async (source, day) => scrapeSource(db, this.env, source, day),
      backfill: async (days) => {
        await backfillRecent(db, this.env, days);
      },
    };
    return dataServices(db, this.env).scrapeDaily.run(
      step,
      this.env,
      scraper,
      edition,
      Boolean(event.payload?.fetchOnly),
    );
  }
}

/**
 * Writing the briefings that came due, as a Workflow: each as its own retried
 * step, handled by {@link WriteDueBriefings} in the workflows.
 */
export class BriefingRun extends WorkflowEntrypoint<CloudflareEnv> {
  override async run(
    event: Readonly<WorkflowEvent<{ due: DueBriefing[]; at: string }>>,
    step: WorkflowStep,
  ): Promise<{ due: number; written: number }> {
    const db = createDatabase(this.env.DB);
    return dataServices(db, this.env).writeDueBriefings.run(
      step,
      this.env,
      event.payload.due,
      new Date(event.payload.at),
    );
  }
}

/** What an import run is asked to do: follow these entries for this person. */
export interface ImportParams {
  readonly id: string;
  readonly user: number;
  readonly feeds: readonly OpmlFeed[];
}

/**
 * A large OPML import, as a Workflow: the entries are followed a chunk at a
 * time, and the first new feeds are fetched, by {@link RunFeedImport}. The
 * import's progress is kept in the feed import table, which is what a person
 * polling the import reads.
 */
export class FeedImportRun extends WorkflowEntrypoint<
  CloudflareEnv,
  ImportParams
> {
  override async run(
    event: Readonly<WorkflowEvent<ImportParams>>,
    step: WorkflowStep,
  ): Promise<{ added: number }> {
    const { id, user, feeds } = event.payload;
    const db = createDatabase(this.env.DB);
    const refresh = {
      refresh: async (source: { readonly id: number; readonly url: string }) =>
        refreshSource(db, this.env, source),
    };
    return new RunFeedImport(
      dataServices(db, this.env).imports,
      refresh,
      IMPORT_CHUNK,
    ).run(step, id, user, feeds);
  }
}

/**
 * The handlers this app adds to the Worker, besides `fetch`. `scheduled` runs
 * every five minutes: it starts a {@link DailyScrape} run, starts the briefings
 * that came due, and deletes what no longer serves anyone.
 */
const extraHandlers: Partial<ExportedHandler<CloudflareEnv>> = {
  async scheduled(event, env) {
    const at = new Date(event.scheduledTime);
    const db = createDatabase(env.DB);
    const services = dataServices(db, env);
    try {
      const fetchOnly = !services.cadence.isDailyRun(event.scheduledTime);
      const run = await env.DAILY_SCRAPE.create({ params: { fetchOnly } });
      logInfo({ event: 'scrape.started', run: run.id, fetchOnly });
    } catch (error) {
      logError({ event: 'scrape.failed', error: errorMessage(error) });
    }
    await services.startBriefings.run(env, at);
    await new PurgeExpired(
      services.cadence,
      { purge: async (now) => purgeAuthData(db, now) },
      services.imports,
    ).run(at);
  },
};

export default extraHandlers;
