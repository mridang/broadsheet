/**
 * @packageDocumentation
 *
 * The editions module.
 *
 * @example
 * ```ts
 * const editions = new EditionsService(new EditionsRepository(db));
 * ```
 */

export { EditionsRepository } from '@/domain/modules/editions/repository';
export { EditionsService } from '@/domain/modules/editions/service';
export type { EditionsPorts } from '@/domain/modules/editions/ports';
export type {
  CustomEdition,
  EditionChanges,
  IssueListing,
  NewBriefing,
  StoredBriefing,
  StoredEditionIssue,
  StoredIssue,
} from '@/domain/modules/editions/model';
export { IssueDates, EditionRows } from '@/domain/modules/editions/model';
