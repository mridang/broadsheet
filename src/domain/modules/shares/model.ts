/**
 * @packageDocumentation
 *
 * What a shared story is and how a page of shares is asked for. A share is a
 * person passing a story on to everyone, with an optional comment; it shows
 * the sharer's id and name, never their email, so a reader can see who shared
 * a story without learning how to reach them.
 */

import type { articles } from '@/domain/db/schema';

/**
 * An article as a shared story shows it: every column of the article except its
 * body text. It is derived from the articles table, so this module does not
 * import the articles module.
 */
export type SharedArticle = Omit<typeof articles.$inferSelect, 'body_text'>;

/** A shared story. */
export interface SharedStory {
  /** The share's id, which orders shares: newer shares have larger ids. */
  readonly id: number;
  /** The story that was shared, with the fields every list shows. */
  readonly article: SharedArticle;
  /** The sharer's comment, or null when they left none. */
  readonly comments: string | null;
  /** When the story was shared, or null when the database does not say. */
  readonly shared_at: string | null;
  /** Who shared it. Their name is null when they have none. */
  readonly sharer: { readonly id: number; readonly name: string | null };
}

/** The outcome of sharing a story: the share, and whether it was new. */
export interface SharedStoryResult {
  /** The share as it now stands. */
  readonly story: SharedStory;
  /** True when the person had not shared the story before. */
  readonly created: boolean;
}

/** Where a page of shares starts, how long it is, and whose. */
export interface ShareQuery {
  /** Only these people's shares; every share when left out. */
  readonly userIds?: readonly number[];
  /** Only shares with a smaller id: the last one already shown. */
  readonly before?: number;
  /** How many shares the page holds. */
  readonly limit: number;
}
