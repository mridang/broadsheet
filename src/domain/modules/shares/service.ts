/**
 * @packageDocumentation
 *
 * What the rest of the app asks of shared stories: share a story, stop sharing
 * it, and list the shares. The service keeps the facts and owns no rules of
 * its own beyond the repository's.
 */

import type { SharesRepository } from '@/domain/modules/shares/repository';
import type {
  SharedStory,
  SharedStoryResult,
  ShareQuery,
} from '@/domain/modules/shares/model';

/** The shared stories of the app. */
export class SharesService {
  constructor(readonly store: SharesRepository) {}

  /**
   * Share a story, or replace the comment of an earlier share. The caller
   * checks the article is one the person may see.
   */
  async share(
    userId: number,
    articleId: number,
    comments: string | null,
  ): Promise<SharedStoryResult> {
    return this.store.share(userId, articleId, comments);
  }

  /** Stop sharing a story. True when the person had shared it. */
  async unshare(userId: number, articleId: number): Promise<boolean> {
    return this.store.unshare(userId, articleId);
  }

  /** Shares, newest first, asking for one more than the limit. */
  async list(query: ShareQuery): Promise<SharedStory[]> {
    return this.store.list(query);
  }
}
