import { afterEach, describe, expect, it } from '@jest/globals';

import { RunFeedImport } from '@/domain/workflows/run-feed-import';
import { captureLogs } from '../../helpers/logs';
import { stepRunner, standIn } from '../../helpers/workflow-double';
import type {
  ImportChunks,
  SourceRefresh,
} from '@/domain/workflows/run-feed-import';
import type { OpmlFeed } from '@/domain/api/opml';

const logs = captureLogs();
const calls: string[] = [];
/** Chunks of this many entries that fail, and sources whose fetch fails. */
const failingChunks = new Set<number>();
const failingFetches = new Set<number>();

/** Follows entries, two at a time, and fetches new feeds from 100 up. */
function importing(): RunFeedImport {
  return new RunFeedImport(
    standIn<ImportChunks>({
      importChunk: async (
        id: string,
        user: number,
        entries: readonly OpmlFeed[],
      ) => {
        calls.push(`chunk:${id}:${user}:${entries.length}`);
        if (failingChunks.has(entries.length)) {
          throw new Error('database down');
        }
        return entries.map((_entry, index) => ({
          id: 100 + index,
          url: `https://f.test/${index}`,
        }));
      },
      finish: async (id: string, status: string) => {
        calls.push(`finish:${id}:${status}`);
      },
    }),
    standIn<SourceRefresh>({
      refresh: async (source: { readonly id: number }) => {
        calls.push(`refresh:${source.id}`);
        if (failingFetches.has(source.id)) {
          throw new Error('feed down');
        }
      },
    }),
    2,
  );
}

const feeds = (n: number): OpmlFeed[] =>
  Array.from({ length: n }, (_v, index) => ({
    url: `https://f.test/${index}`,
  }));

afterEach(() => {
  calls.length = 0;
  failingChunks.clear();
  failingFetches.clear();
});

describe('RunFeedImport', () => {
  it('follows the entries a chunk per step, marks it complete, then fetches the new feeds', async () => {
    const steps: string[] = [];
    expect(
      await importing().run(stepRunner(steps), 'imp', 7, feeds(3)),
    ).toEqual({ added: 3 });
    expect(steps).toEqual([
      'step:import feeds from 0',
      'step:import feeds from 2',
      'step:mark complete',
      'step:fetch source 100',
      'step:fetch source 101',
      'step:fetch source 100',
    ]);
    expect(calls).toEqual([
      'chunk:imp:7:2',
      'chunk:imp:7:1',
      'finish:imp:complete',
      'refresh:100',
      'refresh:101',
      'refresh:100',
    ]);
  });

  it('marks the import failed when a chunk still fails and fetches nothing', async () => {
    const steps: string[] = [];
    failingChunks.add(1);
    expect(
      await importing().run(stepRunner(steps), 'imp', 7, feeds(3)),
    ).toEqual({ added: 2 });
    expect(calls).toContain('finish:imp:failed');
    expect(steps).not.toContain('step:fetch source 100');
    expect(JSON.stringify(logs.lines)).toContain('import.failed');
  });

  it('logs a first fetch that fails and fetches the next', async () => {
    failingFetches.add(100);
    await importing().run(stepRunner([]), 'imp', 7, feeds(2));
    expect(JSON.stringify(logs.lines)).toContain('fetch.failed');
    expect(calls).toContain('refresh:101');
  });
});
