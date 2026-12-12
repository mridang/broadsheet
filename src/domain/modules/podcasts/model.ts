/**
 * @packageDocumentation
 *
 * What a podcast search returns. Each podcast carries the feed a listener
 * follows, and the rest is what the search page shows beside it.
 */

/** A podcast found by search, with its feed. */
export interface Podcast {
  readonly name: string;
  readonly author?: string;
  readonly artwork?: string;
  readonly feed_url: string;
  readonly genre?: string;
  readonly episodes?: number;
  readonly link?: string;
}
