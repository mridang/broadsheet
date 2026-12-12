/**
 * @packageDocumentation
 *
 * What a feed token is. A feed reader cannot sign in, so a person hands it a
 * secret address instead; the token behind that address says which stories the
 * feed lists. Only the hash of the secret is stored, so the address in the
 * reader is the whole credential.
 */

import type { feedTokens } from '@/domain/db/schema';

/** What a feed token shows. */
export const FEED_SCOPES = [
  'saves',
  'section',
  'edition',
  'search',
  'highlights',
] as const;

/** One kind of feed. */
export type FeedScope = (typeof FEED_SCOPES)[number];

/**
 * Which stories a section or edition feed keeps: all of them, the ones not
 * disliked (NewsBlur's unread), or only the liked ones (its focus).
 */
export const FEED_FILTERS = ['all', 'unread', 'focus'] as const;

/** One story filter. */
export type FeedFilter = (typeof FEED_FILTERS)[number];

/**
 * How well the classifiers liked a story: a super dislike (-2), a dislike (-1),
 * neutral (0) or a like (1). The same scores the render module produces, kept
 * here so the tokens module does not import the render module.
 */
export type StoryScore = -2 | -1 | 0 | 1;

/** A token a feed reader fetches `/feed.xml` with (its hash only). */
export type FeedToken = Omit<
  typeof feedTokens.$inferSelect,
  'scope' | 'filter'
> & {
  readonly scope: FeedScope;
  readonly filter: FeedFilter;
};

/** What a new feed token shows. */
export interface FeedTokenInput {
  readonly scope: FeedScope;
  readonly tag?: string;
  readonly section_id?: number;
  /** The saved search a `search` feed follows. */
  readonly search_id?: number;
  readonly filter?: FeedFilter;
}
