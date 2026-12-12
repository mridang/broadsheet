/**
 * @packageDocumentation
 *
 * What the rest of the app asks of shared stories: share a story, stop sharing
 * it, and list the shares. The service writes the share through its repository
 * and reads it back through the story reader it is given, so the result always
 * carries the story and sharer as they now stand.
 */

import type { SharesRepository } from '@/domain/modules/shares/repository';
import type { SharesPorts } from '@/domain/modules/shares/ports';
import type {
  SharedStory,
  SharedStoryResult,
  ShareQuery,
} from '@/domain/modules/shares/model';

/** The shared stories of the app. */
export class SharesService {
  /**
   * @param store - the repository that writes the shares
   * @param ports - the reader that shows each share with its story and sharer
   */
  constructor(
    readonly store: SharesRepository,
    readonly ports: SharesPorts,
  ) {}

  /**
   * Share a story, or replace the comment of an earlier share of it.
   *
   * @param userId - the sharer
   * @param articleId - the article shared
   * @param comments - the sharer's comment, or null for none
   * @returns the share as it now stands, and whether it is new
   */
  async share(
    userId: number,
    articleId: number,
    comments: string | null,
  ): Promise<SharedStoryResult> {
    const created = await this.store.share(userId, articleId, comments);
    const story = await this.ports.stories.story(userId, articleId);
    return { story, created };
  }

  /**
   * Stop sharing a story.
   *
   * @param userId - the sharer
   * @param articleId - the article no longer shared
   * @returns true when the person had shared it
   */
  async unshare(userId: number, articleId: number): Promise<boolean> {
    return this.store.unshare(userId, articleId);
  }

  /**
   * A page of shares, newest first.
   *
   * @param query - whose shares, where the page starts, and its length
   * @returns the page, which holds one more share than asked when another follows
   */
  async list(query: ShareQuery): Promise<SharedStory[]> {
    return this.ports.stories.list(query);
  }

  /**
   * The ids of the articles a person shares, for marking them in a list.
   *
   * @param userId - the sharer
   * @returns the shared article ids
   */
  async sharedArticleIds(userId: number): Promise<Set<number>> {
    return this.store.sharedArticleIds(userId);
  }
}
