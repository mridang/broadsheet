import { afterEach, describe, expect, it } from '@jest/globals';

import { FetchSources } from '@/domain/workflows/fetch-sources';
import { stepRunner, standIn } from '../../helpers/workflow-double';
import type { SourceScraper } from '@/domain/workflows/fetch-sources';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { SourcesService } from '@/domain/modules/sources';

const calls: string[] = [];
/** Sources whose fetch throws, and sources whose answer is refused. */
const failing = new Set<number>();
const refusing = new Set<number>();

const scraper = standIn<SourceScraper>({
  fallbackError: 'The feed could not be fetched.',
  scrape: async (source: { readonly id: number }, edition: string) => {
    calls.push(`scrape:${source.id}:${edition}`);
    if (failing.has(source.id)) {
      throw new Error('feed down');
    }
    if (refusing.has(source.id)) {
      return { articles: 0, failed: 'The feed answered HTTP 404.' };
    }
    return { articles: 5 };
  },
  backfill: async () => undefined,
});

/** The fetch of the two due sources, with the failures set above. */
const fetching = () =>
  new FetchSources(
    standIn<FeedsReadModel>({
      dueSources: async () => [
        { id: 1, url: 'https://a.test/f', title: 'A' },
        { id: 2, url: 'https://b.test/f', title: 'B' },
      ],
    }),
    standIn<SourcesService>({
      recordFetch: async (id: number, error?: string) => {
        calls.push(`recordFetch:${id}:${error}`);
      },
    }),
  );

afterEach(() => {
  calls.length = 0;
  failing.clear();
  refusing.clear();
});

describe('FetchSources', () => {
  it('fetches each due source as its own step and totals the stories', async () => {
    const steps: string[] = [];
    expect(
      await fetching().run(stepRunner(steps), scraper, '2026-11-01'),
    ).toEqual({ sources: 2, ok: 2, articles: 10 });
    expect(steps).toEqual([
      'step:list sources',
      'step:fetch source 1',
      'step:fetch source 2',
    ]);
    expect(calls).toEqual(['scrape:1:2026-11-01', 'scrape:2:2026-11-01']);
  });

  it('records a source that still fails and moves on', async () => {
    const steps: string[] = [];
    failing.add(1);
    expect(
      await fetching().run(stepRunner(steps), scraper, '2026-11-01'),
    ).toEqual({ sources: 2, ok: 1, articles: 5 });
    expect(steps).toContain('step:record failure of source 1');
    expect(calls).toContain('recordFetch:1:feed down');
    expect(calls).toContain('scrape:2:2026-11-01');
  });

  it('counts a refused source without recording it again', async () => {
    const steps: string[] = [];
    refusing.add(1);
    expect(
      await fetching().run(stepRunner(steps), scraper, '2026-11-01'),
    ).toEqual({ sources: 2, ok: 1, articles: 5 });
    expect(steps).not.toContain('step:record failure of source 1');
  });
});
