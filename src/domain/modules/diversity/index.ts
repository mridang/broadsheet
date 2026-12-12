/**
 * @packageDocumentation
 *
 * Spreading a ranked list out. A trending list is ordered by score, but
 * left as it is, one feed, site, publisher or topic can fill a whole stretch of
 * it. The service walks the list in blocks of {@link BLOCK_SIZE} stories, takes
 * at most one story per feed, site and publisher in each block, and caps the
 * share one source may hold of a long list. The order of the list is kept
 * otherwise, and the same story (by cluster or title) shows only once.
 *
 * @example
 * ```ts
 * const diversity = new DiversityService();
 * const spread = diversity.diversify(ranked, SMALL_FEED_SLOTS);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  BLOCK_SIZE,
  MAX_SOURCE_SHARE,
  MAX_TOPIC_PER_BLOCK,
  SMALL_FEED_FOLLOWERS,
  SMALL_FEED_SLOTS,
} from '@/domain/modules/diversity/model';
export type { Candidate } from '@/domain/modules/diversity/model';
export type { DiversityPorts } from '@/domain/modules/diversity/ports';
export { DiversityService } from '@/domain/modules/diversity/service';
