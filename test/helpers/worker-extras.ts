import { CadenceService } from '@/domain/modules/cadence';
import { FetchSources } from '@/domain/workflows/fetch-sources';
import { LayOutIssues } from '@/domain/workflows/lay-out-issues';
import { ListDueBriefings } from '@/domain/workflows/list-due-briefings';
import { NotifyReaders } from '@/domain/workflows/notify-readers';
import { RunDailyScrape } from '@/domain/workflows/run-daily-scrape';
import { StartBriefings } from '@/domain/workflows/start-briefings';
import { WriteDueBriefings } from '@/domain/workflows/write-due-briefings';
import {
  BriefingRun,
  DailyScrape,
  FeedImportRun,
  scheduledWith,
} from '@/domain/worker-extras';
import { standIn, stepRunner } from './workflow-double';
import type { WorkerDependencies } from '@/domain/worker-extras';
import type { Database } from '@/domain/db/client';
import type { Data } from '@/domain/data';

export const calls: string[] = [];
export const faults = {
  failing: new Set<number>(),
  refusing: new Set<number>(),
  failingIssues: new Set<number>(),
  failingPushes: new Set<number>(),
  failingNotices: new Set<number>(),
  written: new Set<string>(),
  failingBriefings: new Set<number>(),
  thinBriefings: new Set<number>(),
  failingChunks: new Set<number>(),
};

/**
 * The services of the app, with the workflows built over them the way the
 * composition root builds them, so the code under test runs the real workflows.
 */
const wired = (s: Data) => ({
  ...s,
  cadence: new CadenceService(),
  startBriefings: new StartBriefings(
    new ListDueBriefings(s.subscriptions, s.preferences, s.schedules, s.notes),
  ),
  writeDueBriefings: new WriteDueBriefings(
    s.notes,
    s.writeScheduledBriefing,
    s.sendBriefingReady,
  ),
  scrapeDaily: new RunDailyScrape(
    new FetchSources(s.models.feeds, s.sources),
    s.clusterArticles,
    new NotifyReaders(s.notifications, s.notifyNewStories),
    new LayOutIssues(
      s.subscriptions,
      s.editions,
      s.publishIssue,
      s.sendIssueReady,
      s.publishEditionIssue,
    ),
  ),
});

let purgeFails = false;

/** Makes the purge of the auth data fail, or succeed again. */
export function setPurgeFails(value: boolean): void {
  purgeFails = value;
}

/** The collaborators of the adapter, as fakes that record each call in `calls`. */
export const fakeDeps: WorkerDependencies = {
  createDatabase: () => standIn<Database>('db'),
  dataServices: () =>
    wired(
      standIn<Data>({
        imports: {
          importChunk: async (id: string, user: number, feeds: unknown[]) => {
            calls.push(`chunk:${id}:${user}:${feeds.length}`);
            if (faults.failingChunks.has(feeds.length)) {
              throw new Error('database down');
            }
            return feeds.map((_f, index) => ({
              id: 100 + index,
              url: `https://f.test/${index}`,
            }));
          },
          finish: async (id: string, status: string) => {
            calls.push(`finish:${id}:${status}`);
          },
          purgeFinished: async (before: Date) => {
            calls.push(`purgeImports:${before.toISOString()}`);
            return 1;
          },
        },
        clusterArticles: {
          run: async (edition: string) => {
            calls.push(`cluster:${edition}`);
            return { articles: 10, clusters: 1 };
          },
        },
        models: {
          feeds: {
            dueSources: async () => [
              { id: 1, url: 'https://a.test/f', title: 'A' },
              { id: 2, url: 'https://b.test/f', title: 'B' },
            ],
          },
        },
        schedules: {
          dueSlots: (prefs: { briefing_enabled: boolean }) =>
            prefs.briefing_enabled
              ? [
                  { slot: 'morning', date: '2026-11-01' },
                  { slot: 'evening', date: '2026-11-01' },
                ]
              : [],
        },
        sendBriefingReady: {
          run: async (_env: unknown, user: number, id: number) => {
            calls.push(`briefing-push:${user}:${id}`);
            return { sent: 1, failed: 0, removed: 0 };
          },
        },
        sendIssueReady: {
          run: async (_env: unknown, user: number, date: string) => {
            calls.push(`push:${user}:${date}`);
            if (faults.failingPushes.has(user)) {
              throw new Error('database down');
            }
            return { sent: 1, failed: 0, removed: 0 };
          },
        },
        notifyNewStories: {
          run: async (_env: unknown, user: number, date: string) => {
            calls.push(`notice:${user}:${date}`);
            if (faults.failingNotices.has(user)) {
              throw new Error('database down');
            }
            return { stories: 1, pushed: 1, emailed: 0, hooked: 0 };
          },
        },
        writeScheduledBriefing: {
          run: async (user: number, slot: string, date: string) => {
            calls.push(`brief:${user}:${slot}:${date}`);
            if (faults.failingBriefings.has(user)) {
              throw new Error('model down');
            }
            if (faults.thinBriefings.has(user)) {
              return { replaced: false };
            }
            return {
              briefing: { id: 40, title: 'Morning', status: 'complete' },
              replaced: false,
            };
          },
        },
        subscriptions: { readerIds: async () => [7, 8] },
        publishIssue: {
          run: async (user: number, date: string) => {
            calls.push(`issue:${user}:${date}`);
            if (faults.failingIssues.has(user)) {
              throw new Error('model down');
            }
            return 3;
          },
        },
        publishEditionIssue: {
          run: async (edition: { id: number }, date: string) => {
            calls.push(`edition:${edition.id}:${date}`);
            if (faults.failingIssues.has(edition.id)) {
              throw new Error('model down');
            }
            return 2;
          },
        },
        notifications: {
          notifiedUserIds: async () => [7],
          ruleUserIds: async () => [7, 9],
        },
        preferences: {
          all: async () => new Map([[8, { briefing_enabled: false }]]),
        },
        notes: {
          findBriefing: async (user: number, slot: string, date: string) =>
            faults.written.has(`${user}:${slot}:${date}`)
              ? { id: 1 }
              : undefined,
        },
        editions: {
          allCustomEditions: async () => [{ id: 30, user_id: 7 }],
        },
        sources: {
          recordFetch: async (id: number, error?: string) => {
            calls.push(`recordFetch:${id}:${error}`);
          },
        },
      }),
    ),
  scrapeSource: async (_db, _env, source, edition) => {
    calls.push(`scrape:${source.id}:${edition}`);
    if (faults.failing.has(source.id)) {
      throw new Error('feed down');
    }
    if (faults.refusing.has(source.id)) {
      return { articles: 0, failed: 'The feed answered HTTP 404.' };
    }
    return { articles: 5 };
  },
  refreshSource: async (_db, _env, source) => {
    calls.push(`refresh:${source.id}`);
    if (faults.failing.has(source.id)) {
      throw new Error('feed down');
    }
    return { ok: true, n: 1 };
  },
  backfillRecent: async (_db, _env, days) => {
    calls.push(`backfillRecent:${days}`);
    return { filled: 0 };
  },
  purgeAuthData: async (_db, now) => {
    calls.push(`purgeAuth:${now}`);
    if (purgeFails) {
      throw new Error('database down');
    }
  },
  fetchFailed: 'The feed could not be fetched.',
  importChunk: 2,
};

const ctx = standIn<ExecutionContext>({});
const env = standIn<CloudflareEnv>({ DB: {} });
/** The Workflow classes, built with the fakes as the Worker builds them with the production ones. */
export const dailyScrape = new DailyScrape(ctx, env, fakeDeps);
export const briefingRun = new BriefingRun(ctx, env, fakeDeps);
export const feedImportRun = new FeedImportRun(ctx, env, fakeDeps);

/** The cron trigger that fires at `time`, every five minutes. */
export const tick = (time: string): ScheduledController => ({
  cron: '*/5 * * * *',
  scheduledTime: Date.parse(time),
  noRetry: () => undefined,
});

/** A step runner like the Workflows one: names each step and runs it once. */
export const step = stepRunner(calls);

/** Run the Workflow as if started on 1 November 2026. */
export const run = async (payload: { fetchOnly?: boolean } = {}) =>
  dailyScrape.run(
    standIn({
      payload,
      timestamp: new Date('2026-11-01T06:00:00Z'),
      instanceId: 'run',
      workflowName: 'daily-scrape',
    }),
    step,
  );

/** The cron handler over the fakes. */
export const scheduled = scheduledWith(fakeDeps);

/** Clears every fake and failure, so each test starts as the first did. */
export function resetDouble(): void {
  faults.failingChunks.clear();
  purgeFails = false;
  faults.written.clear();
  faults.failingBriefings.clear();
  faults.thinBriefings.clear();
  calls.length = 0;
  faults.failing.clear();
  faults.refusing.clear();
  faults.failingIssues.clear();
  faults.failingPushes.clear();
  faults.failingNotices.clear();
}
