/**
 * @packageDocumentation
 *
 * Editions and issues: the briefings written for a person, the papers stored
 * for a day (their own and each custom edition's), and the custom editions
 * themselves with the rules that pick their stories. It owns those tables and
 * the date arithmetic that names an issue (`IssueDates`). Choosing the stories
 * is the work of the briefing and workflow code.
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
  IssueListing,
  NewBriefing,
  StoredBriefing,
  StoredEditionIssue,
  StoredIssue,
} from '@/domain/modules/editions/model';
export { IssueDates, EditionRows } from '@/domain/modules/editions/model';
