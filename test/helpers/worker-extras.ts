import { jest } from '@jest/globals';
import { CadenceService } from '@/domain/modules/cadence';
import { FetchSources } from '@/domain/workflows/fetch-sources';
import { LayOutIssues } from '@/domain/workflows/lay-out-issues';
import { ListDueBriefings } from '@/domain/workflows/list-due-briefings';
import { NotifyReaders } from '@/domain/workflows/notify-readers';
import { RunDailyScrape } from '@/domain/workflows/run-daily-scrape';
import { StartBriefings } from '@/domain/workflows/start-briefings';
import { WriteDueBriefings } from '@/domain/workflows/write-due-briefings';
import { standIn, stepRunner } from './workflow-double';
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

// eslint-disable-next-line tslop/no-module-mocking -- @/domain/db/client is imported directly by the code under test, which has no injection point; ESM needs the module replaced before the import
jest.unstable_mockModule('@/domain/db/client', () => ({
  createDatabase: () => 'db',
}));

// eslint-disable-next-line tslop/no-module-mocking -- @/domain/services is imported directly by the code under test, which has no injection point; ESM needs the module replaced before the import
jest.unstable_mockModule('@/domain/services', () => ({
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
}));

// eslint-disable-next-line tslop/no-module-mocking -- @/domain/scraping/index is imported directly by the code under test, which has no injection point; ESM needs the module replaced before the import
jest.unstable_mockModule('@/domain/scraping/index', () => ({
  FETCH_FAILED: 'The feed could not be fetched.',
  scrapeSource: async (
    _db: unknown,
    _env: unknown,
    source: { id: number },
    edition: string,
  ) => {
    calls.push(`scrape:${source.id}:${edition}`);
    if (faults.failing.has(source.id)) {
      throw new Error('feed down');
    }
    if (faults.refusing.has(source.id)) {
      return { articles: 0, failed: 'The feed answered HTTP 404.' };
    }
    return { articles: 5 };
  },
  refreshSource: async (
    _db: unknown,
    _env: unknown,
    source: { id: number },
  ) => {
    calls.push(`refresh:${source.id}`);
    if (faults.failing.has(source.id)) {
      throw new Error('feed down');
    }
    return { ok: true, n: 1 };
  },
  backfillRecent: async (_db: unknown, _env: unknown, days: number) => {
    calls.push(`backfillRecent:${days}`);
  },
  todayEdition: () => new Date().toISOString().slice(0, 10),
}));

let purgeFails = false;

/** Makes the mocked purge of the auth data fail, or succeed again. */
export function setPurgeFails(value: boolean): void {
  purgeFails = value;
}

// eslint-disable-next-line tslop/no-module-mocking -- @/domain/modules/imports is imported directly by the code under test for its chunk size, which has no injection point; ESM needs the module replaced before the import
jest.unstable_mockModule('@/domain/modules/imports', () => ({
  IMPORT_CHUNK: 2,
}));

// eslint-disable-next-line tslop/no-module-mocking -- @/domain/auth/purge is imported directly by the code under test, which has no injection point; ESM needs the module replaced before the import
jest.unstable_mockModule('@/domain/auth/purge', () => ({
  purgeAuthData: async (_db: unknown, now: number) => {
    calls.push(`purgeAuth:${now}`);
    if (purgeFails) {
      throw new Error('database down');
    }
  },
}));

const workerExtras = await import('@/domain/worker-extras');
export const { BriefingRun, DailyScrape, FeedImportRun } = workerExtras;
/** The cron trigger that fires at `time`, every five minutes. */
export const tick = (time: string): ScheduledController => ({
  cron: '*/5 * * * *',
  scheduledTime: Date.parse(time),
  noRetry: () => undefined,
});

/** The cron handler, which the Worker always has. */
const { scheduled: cronHandler } = workerExtras.default;
if (!cronHandler) {
  throw new TypeError('the Worker has no scheduled handler');
}

/** A step runner like the Workflows one: names each step and runs it once. */
export const step = stepRunner(calls);

/** Run the Workflow as if started on 1 November 2026. */
export const run = async (payload: { fetchOnly?: boolean } = {}) =>
  DailyScrape.prototype.run.call(
    { env: { DB: {} } },
    {
      payload,
      timestamp: new Date('2026-11-01T06:00:00Z'),
      instanceId: 'run',
      workflowName: 'daily-scrape',
    },
    step,
  );

export const scheduled = cronHandler;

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
