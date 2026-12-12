/**
 * @packageDocumentation
 *
 * The trending lists: how a story's readers are scored per list, which
 * stories make a list at all, and how a follow counts less the older it is.
 * Each list keeps its best stories by a fixed order, and a story needs at least
 * {@link MIN_PEOPLE} people behind it before it trends. The module holds no
 * state and reads no database. Spreading the ranked list out so no feed or
 * topic crowds it is the diversity module's job.
 *
 * `MAX_READ_SECONDS` is a copy of the reading module's value, since neither module
 * may import the other. The trending test checks that the two stay equal.
 *
 * @example
 * ```ts
 * const trending = new TrendingService();
 * const scored = trending.rank('reads', { id: 7, seconds: [5, 90], savers: 0, words: 0 });
 * // { id: 7, count: 2, keys: [2, 95] }
 * const sorted = [scored, other].toSorted((a, b) => trending.byRank(a, b));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  GOOD_READ_FALLBACK_READERS,
  GOOD_READ_SECONDS,
  LIST_SIZE,
  MAX_READ_SECONDS,
  MIN_FOLLOW_SCORE,
  MIN_GOOD_WORDS,
  MIN_LONG_WORDS,
  MIN_PEOPLE,
  MIN_READ_SECONDS,
} from '@/domain/modules/trending/model';
export type {
  Activity,
  ListOrder,
  Ranked,
} from '@/domain/modules/trending/model';
export type { TrendingPorts } from '@/domain/modules/trending/ports';
export { TrendingService } from '@/domain/modules/trending/service';
export {
  TRENDING_ORDERS,
  SOURCE_ORDERS,
} from '@/domain/modules/trending/model';
export type {
  TrendingOrder,
  TrendingQuery,
  SourceOrder,
  SourceTrendingQuery,
  TrendingSource,
  TrendingKind,
  RankedSource,
} from '@/domain/modules/trending/model';
