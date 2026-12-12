/**
 * @packageDocumentation
 *
 * The `shares` table: sharing a story (or replacing the comment of an earlier
 * share), stopping a share, and listing shares newest first. The `articles` and
 * `users` tables are joined only to name each share's story and sharer; the
 * module writes nothing to them.
 */

import { and, desc, eq, getTableColumns, inArray, lt } from 'drizzle-orm';
import { articles, shares, users } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';
import type {
  SharedArticle,
  SharedStory,
  SharedStoryResult,
  ShareQuery,
} from '@/domain/modules/shares/model';

/** Every column of an article but its body text: what a list selects. */
const { body_text: _bodyText, ...summaryColumns } = getTableColumns(articles);

/** The shares joined to their articles and sharers. */
function sharedRows(db: Database) {
  return db
    .select({
      id: shares.id,
      article: summaryColumns,
      comments: shares.comments,
      shared_at: shares.created_at,
      sharer_id: users.id,
      sharer_name: users.name,
    })
    .from(shares)
    .innerJoin(articles, eq(shares.article_id, articles.id))
    .innerJoin(users, eq(shares.user_id, users.id));
}

/** A joined share row as a {@link SharedStory}. */
function storyOf(row: {
  id: number;
  article: SharedArticle;
  comments: string | null;
  shared_at: string | null;
  sharer_id: number;
  sharer_name: string | null;
}): SharedStory {
  return {
    id: row.id,
    article: row.article,
    comments: row.comments,
    shared_at: row.shared_at,
    sharer: { id: row.sharer_id, name: row.sharer_name },
  };
}

/** Reads and writes the shares of the people who use the paper. */
export class SharesRepository {
  constructor(readonly db: Database) {}

  /**
   * Share a story, replacing the comment of an earlier share. The caller
   * checks the article is one the person may see.
   */
  async share(
    userId: number,
    articleId: number,
    comments: string | null,
  ): Promise<SharedStoryResult> {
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
    const [story] = await sharedRows(this.db).where(
      and(eq(shares.user_id, userId), eq(shares.article_id, articleId)),
    );
    return { story: storyOf(story!), created: !before };
  }

  /** Stop sharing a story. True when the person had shared it. */
  async unshare(userId: number, articleId: number): Promise<boolean> {
    const removed = await this.db
      .delete(shares)
      .where(and(eq(shares.user_id, userId), eq(shares.article_id, articleId)))
      .returning({ id: shares.id });
    return removed.length > 0;
  }

  /**
   * Shares, newest first. Asks for one more than `limit`, so the caller can
   * tell whether another page follows.
   */
  async list({ userIds, before, limit }: ShareQuery): Promise<SharedStory[]> {
    const rows = await sharedRows(this.db)
      .where(
        and(
          userIds ? inArray(shares.user_id, [...userIds]) : undefined,
          before === undefined ? undefined : lt(shares.id, before),
        ),
      )
      .orderBy(desc(shares.id))
      .limit(limit + 1);
    return rows.map((row) => storyOf(row));
  }
}
