/**
 * @packageDocumentation
 *
 * OPML imports: following a file of feeds, in one go or a chunk at a time for
 * a large file, and the progress a person watches while it runs. The module
 * owns the `feed_imports` table; following the feeds is a workflow it is given
 * through its importer port.
 *
 * @example
 * ```ts
 * const importer = new ImportFeeds(subscriptions, feeds);
 * const imports = new ImportsService(new ImportsRepository(db), {
 *   importer,
 * });
 * const run = await imports.start(userId, entries.length);
 * const added = await imports.importChunk(run.id, userId, entries);
 * await imports.finish(run.id, 'complete');
 * ```
 */

export { IMPORT_CHUNK, MAX_IMPORT_FEEDS } from '@/domain/modules/imports/model';
export type {
  ImportedFeed,
  ImportEntry,
  ImportProgress,
  ImportRun,
  ImportStatus,
  ImportSummary,
} from '@/domain/modules/imports/model';
export type {
  FeedImporter,
  ImportsPorts,
} from '@/domain/modules/imports/ports';
export { ImportsRepository } from '@/domain/modules/imports/repository';
export { ImportsService } from '@/domain/modules/imports/service';
