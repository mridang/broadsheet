/**
 * @packageDocumentation
 *
 * The limits that spread a ranked list out: how many stories share a block,
 * how many of one topic a block may hold, how much of a list one source may
 * take, and how many places small feeds are given. Also the shape of a story
 * as the spreading sees it.
 */

/** Stories per diversity block. */
export const BLOCK_SIZE = 12;

/** The most of one topic in a block. */
export const MAX_TOPIC_PER_BLOCK = 3;

/** The most of a list one source may hold. */
export const MAX_SOURCE_SHARE = 0.1;

/** Good reads keep this many places for small feeds, at the head of each block. */
export const SMALL_FEED_SLOTS = 4;

/** A feed counts as small when it has at most this many followers. */
export const SMALL_FEED_FOLLOWERS = 50;

/** What one block of a spread list has taken so far. */
export interface Block<T> {
  readonly block: readonly T[];
  readonly deferred: readonly T[];
  readonly sources: ReadonlySet<number>;
  readonly domains: ReadonlySet<string>;
  readonly publishers: ReadonlySet<string>;
  readonly topics: ReadonlyMap<string, number>;
  readonly clusters: ReadonlySet<number>;
  readonly titles: ReadonlySet<string>;
}

/** What spreading a list out looks at for each story. */
export interface Candidate {
  readonly id: number;
  readonly source: number;
  readonly domain: string;
  readonly publisher: string;
  readonly topic: string;
  readonly cluster: number | null;
  readonly title: string;
  readonly followers: number;
}
