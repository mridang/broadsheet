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

/** The collaborators this adapter reaches for, which a test replaces. */
export interface WorkerDependencies {
  readonly createDatabase: typeof createDatabase;
  readonly dataServices: typeof dataServices;
  readonly scrapeSource: typeof scrapeSource;
  readonly refreshSource: typeof refreshSource;
  readonly backfillRecent: typeof backfillRecent;
  readonly purgeAuthData: typeof purgeAuthData;
  readonly fetchFailed: string;
  readonly importChunk: number;
}

/** The production collaborators, which the Worker runs with. */
export const workerDependencies: WorkerDependencies = {
  createDatabase,
  dataServices,
  scrapeSource,
  refreshSource,
  backfillRecent,
  purgeAuthData,
  fetchFailed: FETCH_FAILED,
  importChunk: IMPORT_CHUNK,
};

/** What a daily run is asked to do: with `fetchOnly`, just the sources that are due. */
interface ScrapeParams {
  readonly fetchOnly?: boolean;
}

/** A Workflow built with the collaborators it is given, the production ones by default. */
abstract class InjectedWorkflow<Payload = unknown> extends WorkflowEntrypoint<
  CloudflareEnv,
  Payload
> {
  readonly deps: WorkerDependencies;
  constructor(
    ctx: ExecutionContext,
    env: CloudflareEnv,
    deps: WorkerDependencies = workerDependencies,
  ) {
    super(ctx, env);
    this.deps = deps;
  }
}

/**
 * The scrape, as a Workflow: the daily pipeline of {@link RunDailyScrape}, with
 * each source fetched as its own retried step. The edition is the day the run
 * was started, so a step replayed after midnight still writes the same day.
 */
export class DailyScrape extends InjectedWorkflow<ScrapeParams | undefined> {
  override async run(
    event: Readonly<WorkflowEvent<ScrapeParams | undefined>>,
    step: WorkflowStep,
  ): Promise<SourceTotals> {
    const { deps, env } = this;
    const db = deps.createDatabase(env.DB);
    const edition = event.timestamp.toISOString().slice(0, 10);
    const scraper: SourceScraper = {
      fallbackError: deps.fetchFailed,
      scrape: async (source, day) => deps.scrapeSource(db, env, source, day),
      backfill: async (days) => {
        await deps.backfillRecent(db, env, days);
      },
    };
    const services = deps.dataServices(db, env);
    return services.scrapeDaily.run(
      step,
      env,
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
export class BriefingRun extends InjectedWorkflow {
  override async run(
    event: Readonly<WorkflowEvent<{ due: DueBriefing[]; at: string }>>,
    step: WorkflowStep,
  ): Promise<{ due: number; written: number }> {
    const { deps, env } = this;
    const db = deps.createDatabase(env.DB);
    const services = deps.dataServices(db, env);
    return services.writeDueBriefings.run(
      step,
      env,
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
export class FeedImportRun extends InjectedWorkflow<ImportParams> {
  override async run(
    event: Readonly<WorkflowEvent<ImportParams>>,
    step: WorkflowStep,
  ): Promise<{ added: number }> {
    const { id, user, feeds } = event.payload;
    const { deps, env } = this;
    const db = deps.createDatabase(env.DB);
    const refresh = {
      refresh: async (source: { readonly id: number; readonly url: string }) =>
        deps.refreshSource(db, env, source),
    };
    return new RunFeedImport(
      deps.dataServices(db, env).imports,
      refresh,
      deps.importChunk,
    ).run(step, id, user, feeds);
  }
}

/** The cron handler: starts a {@link DailyScrape} run, the due briefings and the purge. */
export function scheduledWith(
  deps: WorkerDependencies,
): NonNullable<ExportedHandler<CloudflareEnv>['scheduled']> {
  return async (event, env) => {
    const at = new Date(event.scheduledTime);
    const db = deps.createDatabase(env.DB);
    const services = deps.dataServices(db, env);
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
      { purge: async (now) => deps.purgeAuthData(db, now) },
      services.imports,
    ).run(at);
  };
}

/** The handlers this app adds to the Worker, besides `fetch`. */
const extraHandlers: Partial<ExportedHandler<CloudflareEnv>> = {
  scheduled: scheduledWith(workerDependencies),
};

export default extraHandlers;
