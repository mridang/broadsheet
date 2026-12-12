/**
 * @packageDocumentation
 *
 * What a listening player holds. NewsBlur's media player remembers, for each
 * person, how fast the voice reads, the story being read and how far into it
 * they are, and which stories come next and which were already heard. Each
 * person has one player, and a person who never listened has the empty one.
 */

/** Where a person is in their listening. */
export interface PlayerState {
  /** How fast the voice reads, 1 being normal. */
  readonly rate: number;
  /** The story being read and how far in (a character offset), if any. */
  readonly current: {
    readonly article_id: number;
    readonly position: number;
  } | null;
  /** The stories to read next, in order. */
  readonly queue: readonly number[];
  /** The stories already heard, newest first. */
  readonly history: readonly number[];
}

/**
 * The state of someone who has never listened: normal speed, nothing current,
 * and empty queue and history. Callers must not mutate it, since every such
 * person is handed this same object.
 */
export const EMPTY_PLAYER: PlayerState = {
  rate: 1,
  current: null,
  queue: [],
  history: [],
};
