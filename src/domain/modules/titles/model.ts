/**
 * @packageDocumentation
 *
 * The numbers and shapes behind title matching. A title only counts as the
 * same story when it is long enough to tell apart, and a fuzzy match needs
 * enough significant words on both sides and enough of them shared. The
 * thresholds live here so that the clustering and the layout judge titles by
 * the same rules.
 */

/** Shortest normalised title compared for an exact match. */
export const MIN_TITLE_LENGTH = 10;

/** Fewest significant words a title needs for a fuzzy match. */
export const FUZZY_MIN_WORDS = 5;

/** Fewest shared words a fuzzy title match needs. */
export const FUZZY_MIN_SHARED = 3;

/** Least overlap a fuzzy title match needs, as a share of the smaller title. */
export const FUZZY_MIN_OVERLAP = 0.6;

/** Fewest shared words that confirm an embedding match. */
export const RELATED_MIN_SHARED = 4;

/** Least overlap that confirms an embedding match, as a share of the smaller set. */
export const RELATED_MIN_OVERLAP = 0.45;

/**
 * What two word sets share: how many words, and that count as a share of the
 * smaller set (0 when either set is empty).
 */
export interface TitleOverlap {
  readonly shared: number;
  readonly coefficient: number;
}

/**
 * How two stories relate: 'title' when their titles match exactly or fuzzily,
 * else 'related' (only the embeddings joined them).
 */
export type TitleTier = 'title' | 'related';
