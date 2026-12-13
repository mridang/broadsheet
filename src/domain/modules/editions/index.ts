/**
 * @packageDocumentation
 *
 * Editions: the custom editions a person keeps beside their default paper, with the
 * rules that pick their stories, and the paper each one prints for a day. It owns
 * the `editions` and `edition_issues` tables and the date arithmetic that names an
 * issue (`IssueDates`). Briefings and default issues live in the notes and issues
 * modules.
 *
 * @example
 * ```ts
 * const editions = new EditionsService(new EditionsRepository(db));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { EditionsRepository } from '@/domain/modules/editions/repository';
export { EditionsService } from '@/domain/modules/editions/service';
export type { EditionsPorts } from '@/domain/modules/editions/ports';
export type {
  CustomEdition,
  EditionChanges,
  StoredEditionIssue,
} from '@/domain/modules/editions/model';
export { IssueDates, EditionRows } from '@/domain/modules/editions/model';
