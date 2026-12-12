/**
 * @packageDocumentation
 *
 * A person's reading: the stories they keep and their tags, the notes and
 * highlights on them, how long they read each one, and which stories they have
 * opened. Its tables are `reads` and `saves`, and the shares table is read only
 * to report what a person shares.
 *
 * @example
 * ```ts
 * const reading = new ReadingService(new ReadingRepository(db));
 * ```
 */

export { ReadingRepository } from '@/domain/modules/reading/repository';
export { ReadingService } from '@/domain/modules/reading/service';
export type { ReadingPorts } from '@/domain/modules/reading/ports';
export { MAX_READ_SECONDS } from '@/domain/modules/reading/model';
export type {
  ReadScope,
  TagCount,
  ReadState,
} from '@/domain/modules/reading/model';
export { SavedNotes, StoryClock } from '@/domain/modules/reading/model';
