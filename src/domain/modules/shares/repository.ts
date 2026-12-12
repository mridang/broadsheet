/**
 * @packageDocumentation
 *
 * Data access for the `shares` table: sharing a story (or replacing the comment
 * of an earlier share) and stopping a share. It reads and writes only that table.
 * The stories and sharers a share names are read through the read model that
 * the service is given, because those reads join other tables.
 */

import { and, eq } from 'drizzle-orm';
import { shares } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';

/** Reads and writes the `shares` rows of the people who use the paper. */
export class SharesRepository {
  constructor(readonly db: Database) {}

  /**
   * Share a story, replacing the comment of an earlier share. The caller
   * checks the article is one the person may see.
   *
   * @param userId - the sharer
   * @param articleId - the article shared
   * @param comments - the sharer's comment, or null for none
   * @returns true when the person had not shared the story before
   */
  async share(
    userId: number,
    articleId: number,
    comments: string | null,
  ): Promise<boolean> {
    const [before] = await this.db
      .select({ id: shares.id })
      .from(shares)
      .where(and(eq(shares.user_id, userId), eq(shares.article_id, articleId)))
      .limit(1);
    await this.db
      .insert(shares)
      .values({ user_id: userId, article_id: articleId, comments })
      .onConflictDoUpdate({
        target: [shares.user_id, shares.article_id],
        set: { comments },
      });
    return !before;
  }

  /**
   * Stop sharing a story.
   *
   * @param userId - the sharer
   * @param articleId - the article no longer shared
   * @returns true when the person had shared it
   */
  async unshare(userId: number, articleId: number): Promise<boolean> {
    const removed = await this.db
      .delete(shares)
      .where(and(eq(shares.user_id, userId), eq(shares.article_id, articleId)))
      .returning({ id: shares.id });
    return removed.length > 0;
  }

  /** The ids of the articles this person shares. */
  async sharedArticleIds(userId: number): Promise<Set<number>> {
    const rows = await this.db
      .select({ id: shares.article_id })
      .from(shares)
      .where(eq(shares.user_id, userId));
    return new Set(rows.map((r) => r.id));
  }
}
