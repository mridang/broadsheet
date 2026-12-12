/**
 * @packageDocumentation
 *
 * The read model of shared stories. A share names a story and its sharer, so
 * the list and the single-share read join the `shares` table to `articles` and
 * `users`. Those joins filter, order and page on the joined rows, so they cannot
 * be done in memory without changing results. The SQL is kept unchanged here
 * and is listed as a read-model exception in `AGENTS.md`. The shares module
 * writes its own table and never reads these joins itself.
 */

import { and, desc, eq, getTableColumns, inArray, lt } from 'drizzle-orm';
import { articles, shares, users } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';
import type {
  SharedArticle,
  SharedStory,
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

/** Reads shares with the story and the sharer each one names. */
export class SharedStoriesReadModel {
  /** @param db - the database the joins run on */
  constructor(readonly db: Database) {}

  /**
   * The share a person made of one article, once it exists.
   *
   * @param userId - the sharer
   * @param articleId - the shared article
   * @returns the share with its story and sharer
   */
  async story(userId: number, articleId: number): Promise<SharedStory> {
    const [story] = await sharedRows(this.db).where(
      and(eq(shares.user_id, userId), eq(shares.article_id, articleId)),
    );
    return storyOf(story!);
  }

  /**
   * Shares, newest first. Asks for one more than `limit`, so the caller can
   * tell whether another page follows.
   *
   * @param query - whose shares, where the page starts, and its length
   * @returns the page of shares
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
