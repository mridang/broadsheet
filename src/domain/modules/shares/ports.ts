/**
 * @packageDocumentation
 *
 * What the shares module needs from outside itself. A share is shown with its
 * story and sharer, and those come from the articles and users tables, which
 * this module does not own. So it asks a reader for them, a port that
 * `services.ts` satisfies with the read model over those joins. The module
 * asks no other subject for anything else.
 */

import type { SharedStory, ShareQuery } from '@/domain/modules/shares/model';

/** Reads the shares with the story and the sharer each one names. */
export interface SharedStoryReader {
  /** The share a person made of one article, with its story and sharer. */
  story(userId: number, articleId: number): Promise<SharedStory>;
  /** A page of shares, newest first, with their stories and sharers. */
  list(query: ShareQuery): Promise<SharedStory[]>;
}

/** The things the shares module asks of the rest of the app. */
export interface SharesPorts {
  /** The reader the module shows shares through. */
  readonly stories: SharedStoryReader;
}
