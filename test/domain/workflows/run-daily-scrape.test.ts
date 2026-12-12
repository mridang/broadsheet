import { afterEach, describe, expect, it } from '@jest/globals';

import { RunDailyScrape } from '@/domain/workflows/run-daily-scrape';
import { captureLogs } from '../../helpers/logs';
import { stepRunner, standIn } from '../../helpers/workflow-double';
import type { ClusterArticles } from '@/domain/workflows/cluster-articles';
import type {
  FetchSources,
  SourceScraper,
} from '@/domain/workflows/fetch-sources';
import type { LayOutIssues } from '@/domain/workflows/lay-out-issues';
import type { NotifyReaders } from '@/domain/workflows/notify-readers';

captureLogs();
const calls: string[] = [];

const scraper = standIn<SourceScraper>({
  fallbackError: 'The feed could not be fetched.',
  scrape: async () => ({ articles: 5 }),
  backfill: async (days: number) => {
    calls.push(`backfill:${days}`);
  },
});

/** The daily pipeline over stand-ins that only record that they were run. */
const pipeline = () =>
  new RunDailyScrape(
    standIn<FetchSources>({
      run: async () => ({ sources: 2, ok: 2, articles: 10 }),
    }),
    standIn<ClusterArticles>({
      run: async (edition: string) => {
        calls.push(`cluster:${edition}`);
        return { articles: 10, clusters: 1 };
      },
    }),
    standIn<NotifyReaders>({
      run: async () => {
        calls.push('notify');
      },
    }),
    standIn<LayOutIssues>({
      run: async () => {
        calls.push('layout');
        return 3;
      },
    }),
  );

afterEach(() => {
  calls.length = 0;
});

describe('RunDailyScrape', () => {
  it('runs the whole pipeline in order and returns the fetch totals', async () => {
    const steps: string[] = [];
    expect(
      await pipeline().run(
        stepRunner(steps),
        standIn<CloudflareEnv>({}),
        scraper,
        '2026-11-01',
        false,
      ),
    ).toEqual({ sources: 2, ok: 2, articles: 10 });
    expect(steps).toEqual([
      'step:cluster edition',
      'step:backfill recent editions',
    ]);
    expect(calls).toEqual([
      'cluster:2026-11-01',
      'notify',
      'backfill:7',
      'layout',
    ]);
  });

  it('stops after the fetch when only the due sources are asked for', async () => {
    const steps: string[] = [];
    await pipeline().run(
      stepRunner(steps),
      standIn<CloudflareEnv>({}),
      scraper,
      '2026-11-01',
      true,
    );
    expect(steps).toEqual([]);
    expect(calls).toEqual([]);
  });
});
