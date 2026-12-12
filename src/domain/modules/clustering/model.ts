/**
 * @packageDocumentation
 *
 * The numbers and shapes behind story clustering. A pair of stories counts as
 * one story only when their embeddings are close enough (`SAME_STORY`), and a
 * cluster is capped and kept for a fixed time, so the scoring and the sweep
 * that forgets old clusters judge by the same figures.
 */

/** The Workers AI model articles are embedded with (768 dimensions). */
export const EMBEDDING_MODEL = '@cf/baai/bge-base-en-v1.5';

/** How similar (cosine) two articles must be to count as one story. */
export const SAME_STORY = 0.86;

/** How many days back a story may find its copies (NewsBlur's 120 hours). */
export const LOOKBACK_DAYS = 5;

/** How many days a cluster is kept before it is forgotten. */
export const CLUSTER_TTL_DAYS = 14;

/** The most stories one cluster holds. */
export const MAX_CLUSTER = 10;

/** A title word in more stories than this is too common to pair them by. */
export const COMMON_WORD = 50;

/** Texts per embedding request. */
export const EMBED_BATCH = 50;

/** Ids per Vectorize lookup. */
export const LOOKUP_BATCH = 20;

/**
 * An article as clustering compares it: its title, its source's title and its
 * embedding, when one is known. Without a vector it can still join a story by
 * an exact or fuzzy title match.
 */
export interface ClusterItem {
  readonly id: number;
  readonly source_id: number;
  readonly title: string | null;
  readonly feed_title?: string | null;
  readonly vector?: readonly number[];
}
