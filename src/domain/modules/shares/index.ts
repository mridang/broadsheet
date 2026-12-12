/**
 * @packageDocumentation
 *
 * Shared stories: a person passes a story from their feeds on to everyone, with
 * an optional comment, and anyone can list the shares, everyone's or chosen
 * people's, newest first. A share shows the sharer's id and name, never their
 * email. Sharing a story again replaces its comment, and a share is keyed by
 * the person and the article.
 *
 * @example
 * ```ts
 * const shares = new SharesService(new SharesRepository(db), {
 *   stories: new SharedStoriesReadModel(db),
 * });
 * const { story, created } = await shares.share(userId, articleId, 'Good');
 * const page = await shares.list({ userIds: [userId], limit: 20 });
 * await shares.unshare(userId, articleId);
 * ```
 */

export type {
  SharedStory,
  SharedStoryResult,
  ShareQuery,
} from '@/domain/modules/shares/model';
export type {
  SharedStoryReader,
  SharesPorts,
} from '@/domain/modules/shares/ports';
export { SharesRepository } from '@/domain/modules/shares/repository';
export { SharesService } from '@/domain/modules/shares/service';
