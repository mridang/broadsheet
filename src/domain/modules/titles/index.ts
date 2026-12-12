/**
 * @packageDocumentation
 *
 * Title matching: deciding when two headlines are the same story. A title is
 * normalised, reduced to its significant words and compared by exact text, by
 * shared words, or, when only the embeddings agree, by a looser related test.
 * The service keeps no state and needs nothing from the rest of the app, so a
 * caller builds one wherever it needs to compare headlines.
 *
 * @example
 * ```ts
 * const titles = new TitlesService();
 * titles.matchTier('Mars rover lands safely', 'Mars rover lands safely');
 * // 'title'
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  FUZZY_MIN_OVERLAP,
  FUZZY_MIN_SHARED,
  FUZZY_MIN_WORDS,
  MIN_TITLE_LENGTH,
  RELATED_MIN_OVERLAP,
  RELATED_MIN_SHARED,
} from '@/domain/modules/titles/model';
export type { TitleOverlap, TitleTier } from '@/domain/modules/titles/model';
export type { TitlesPorts } from '@/domain/modules/titles/ports';
export { TitlesService } from '@/domain/modules/titles/service';
