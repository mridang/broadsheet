/**
 * @packageDocumentation
 *
 * What the rest of the app asks of OPML imports. A large import is followed a
 * chunk at a time, and each chunk's result is kept so a person polling the
 * import sees it move. Following the feeds themselves is the importer port's
 * job; this service records what it reports.
 */

import type { ImportsRepository } from '@/domain/modules/imports/repository';
import type { ImportsPorts } from '@/domain/modules/imports/ports';
import type {
  ImportEntry,
  ImportRun,
  ImportStatus,
} from '@/domain/modules/imports/model';

/** The OPML imports of the app. */
export class ImportsService {
  constructor(
    readonly store: ImportsRepository,
    readonly ports: ImportsPorts,
  ) {}

  /**
   * Record a new import of `total` entries for `uid`, which starts running with
   * nothing done.
   *
   * @param uid - the person importing
   * @param total - how many entries the file holds
   * @returns the import, as running
   */
  async start(uid: number, total: number): Promise<ImportRun> {
    return this.store.start(uid, total);
  }

  /** One of the person's imports, or undefined when it is not theirs. */
  async get(uid: number, id: string): Promise<ImportRun | undefined> {
    return this.store.get(uid, id);
  }

  /**
   * Follow one chunk of an import's entries and add what it did to the import.
   *
   * @param id - the import the chunk belongs to
   * @param uid - the person the feeds are followed for
   * @param entries - the chunk's entries, in file order
   * @returns the feeds the chunk newly followed, with their ids and addresses
   */
  async importChunk(
    id: string,
    uid: number,
    entries: readonly ImportEntry[],
  ): Promise<{ readonly id: number; readonly url: string }[]> {
    const summary = await this.ports.importer.run(uid, entries);
    await this.store.addChunk(id, entries.length, summary);
    return summary.feeds.map((feed) => ({ id: feed.source_id, url: feed.url }));
  }

  /** Mark an import done, or failed. */
  async finish(id: string, status: Exclude<ImportStatus, 'running'>) {
    return this.store.finish(id, status);
  }

  /** Delete the imports that finished before `before`, returning how many. */
  async purgeFinished(before: Date): Promise<number> {
    return this.store.purgeFinished(before);
  }
}
