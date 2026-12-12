/**
 * @packageDocumentation
 *
 * A large OPML import, run as a Workflow: the entries are followed a chunk at
 * a time, each chunk its own retried step that adds what it did to the import's
 * progress, so a failure reruns one chunk rather than the file. Then the first
 * few new feeds are fetched so they have stories straight away. A chunk that
 * still fails after its retries marks the import failed with what it did so far.
 */

import { FETCH_STEP } from '@/domain/modules/cadence';
import { errorMessage, logError, logInfo } from '@/utils/log';
import type { OpmlFeed } from '@/domain/api/opml';
import type { WorkflowStep } from 'cloudflare:workers';

/** How many of an import's new feeds are fetched as soon as it is done. */
const FIRST_FETCHES = 10;

/** The progress of an import, as the import keeps it. */
export interface ImportChunks {
  importChunk(
    id: string,
    user: number,
    entries: readonly OpmlFeed[],
  ): Promise<readonly { readonly id: number; readonly url: string }[]>;
  finish(id: string, status: 'complete' | 'failed'): Promise<void>;
}

/** Fetches one source once, writing its stories. */
export interface SourceRefresh {
  refresh(source: {
    readonly id: number;
    readonly url: string;
  }): Promise<{ readonly ok: boolean; readonly n: number }>;
}

/** Follows an import's entries and fetches the first of the feeds it added. */
export class RunFeedImport {
  /**
   * @param imports - follows a chunk of entries and records the progress
   * @param refresh - fetches a feed the import has just followed
   * @param chunkSize - how many entries one step follows
   */
  constructor(
    readonly imports: ImportChunks,
    readonly refresh: SourceRefresh,
    readonly chunkSize: number,
  ) {}

  /**
   * Fetch one feed the import followed, returning null as the step's result.
   *
   * @param source - the feed just followed
   * @returns null, the step result the run has always recorded
   */
  async refreshed(source: {
    readonly id: number;
    readonly url: string;
  }): Promise<null> {
    await this.refresh.refresh(source);
    return null;
  }

  /**
   * Follow every entry of the file for `user`, then fetch the first new feeds.
   *
   * @param step - the Workflow step runner
   * @param id - the import being run
   * @param user - the person the feeds are followed for
   * @param feeds - the entries of the file
   * @returns how many feeds were newly followed
   */
  async run(
    step: WorkflowStep,
    id: string,
    user: number,
    feeds: readonly OpmlFeed[],
  ): Promise<{ added: number }> {
    const chunks = Array.from(
      { length: Math.ceil(feeds.length / this.chunkSize) },
      (_, index) => index * this.chunkSize,
    );
    const imported = await chunks.reduce(
      async (previous, start) => {
        const soFar = await previous;
        if (soFar.failed) {
          return soFar;
        }
        const chunk = feeds.slice(start, start + this.chunkSize);
        try {
          const rows = await step.do(
            `import feeds from ${start}`,
            FETCH_STEP,
            async () => this.imports.importChunk(id, user, chunk),
          );
          return { ...soFar, added: [...soFar.added, ...rows] };
        } catch (error) {
          await step.do('mark failed', async () =>
            this.imports.finish(id, 'failed'),
          );
          logError({
            event: 'import.failed',
            import: id,
            error: errorMessage(error),
          });
          return { ...soFar, failed: true };
        }
      },
      Promise.resolve({
        added: [] as { id: number; url: string }[],
        failed: false,
      }),
    );
    const { added, failed } = imported;
    if (failed) {
      return { added: added.length };
    }
    await step.do('mark complete', async () =>
      this.imports.finish(id, 'complete'),
    );
    await added.slice(0, FIRST_FETCHES).reduce(async (previous, source) => {
      await previous;
      try {
        await step.do(`fetch source ${source.id}`, FETCH_STEP, async () =>
          this.refreshed(source),
        );
      } catch (error) {
        logError({
          event: 'fetch.failed',
          source: source.id,
          error: errorMessage(error),
        });
      }
    }, Promise.resolve());
    logInfo({ event: 'import.completed', import: id, added: added.length });
    return { added: added.length };
  }
}
