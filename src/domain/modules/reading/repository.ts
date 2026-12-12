/**
 * @packageDocumentation
 *
 * The reading module's data access: the queries that read and write only its own
 * tables.
 */

import { and, eq, sql } from 'drizzle-orm';
import { reads, saves, shares } from '@/domain/db/schema';
import { compareText } from '@/domain/shared/intl';
import { tagsOf } from '@/domain/shared/json';
import { MAX_READ_SECONDS, SavedNotes } from '@/domain/modules/reading/model';
import type { Database } from '@/domain/db/client';
import type { TagCount } from '@/domain/modules/reading/model';

const savedNotes = new SavedNotes();

/** Reads and writes the tables of the reading module. */
export class ReadingRepository {
  constructor(readonly db: Database) {}

  /** Stop keeping a story. True when the person had saved it. */
  async unsaveArticle(userId: number, articleId: number): Promise<boolean> {
    const removed = await this.db
      .delete(saves)
      .where(and(eq(saves.user_id, userId), eq(saves.article_id, articleId)))
      .returning({ id: saves.article_id });
    return removed.length > 0;
  }

  /** Forget that the person opened a story. True when they had. */
  async markUnread(userId: number, articleId: number): Promise<boolean> {
    const removed = await this.db
      .delete(reads)
      .where(and(eq(reads.user_id, userId), eq(reads.article_id, articleId)))
      .returning({ id: reads.article_id });
    return removed.length > 0;
  }

  /** The ids of the articles the person saved under `tag`. */
  async taggedArticleIds(userId: number, tag: string): Promise<Set<number>> {
    const rows = await this.db
      .select({ id: saves.article_id })
      .from(saves)
      .where(
        and(
          eq(saves.user_id, userId),
          sql`exists (select 1 from json_each(${saves.tags}) where json_each.value = ${tag})`,
        ),
      );
    return new Set(rows.map((r) => r.id));
  }

  /**
   * Note how long the person spent on a story they read: the longest time
   * recorded wins, capped at {@link MAX_READ_SECONDS}. Undefined when they
   * have no read of it, else the seconds now stored.
   */
  async recordReadTime(
    userId: number,
    articleId: number,
    seconds: number,
  ): Promise<number | undefined> {
    const [row] = await this.db
      .update(reads)
      .set({
        seconds: sql`max(${reads.seconds}, ${Math.min(seconds, MAX_READ_SECONDS)})`,
      })
      .where(and(eq(reads.user_id, userId), eq(reads.article_id, articleId)))
      .returning({ seconds: reads.seconds });
    return row?.seconds;
  }

  /** The ids of the articles this person shares. */
  async sharedArticleIds(userId: number): Promise<Set<number>> {
    const rows = await this.db
      .select({ id: shares.article_id })
      .from(shares)
      .where(eq(shares.user_id, userId));
    return new Set(rows.map((r) => r.id));
  }

  /** A saver's note and highlights on one story, as an annotation, if they saved it. */
  async saveAnnotation(
    userId: number,
    articleId: number,
  ): Promise<string | undefined> {
    const [row] = await this.db
      .select({ notes: saves.notes, highlights: saves.highlights })
      .from(saves)
      .where(and(eq(saves.user_id, userId), eq(saves.article_id, articleId)))
      .limit(1);
    return row
      ? savedNotes.annotation(row.notes, row.highlights).annotation
      : undefined;
  }

  /** The tags on the person's saves, each with how many saves carry it. */
  async savedTagCounts(userId: number): Promise<TagCount[]> {
    const rows = await this.db
      .select({ tags: saves.tags })
      .from(saves)
      .where(eq(saves.user_id, userId));
    const counts = Map.groupBy(
      rows.flatMap((row) => tagsOf(row.tags)),
      (tag) => tag,
    );
    return Array.from(counts, ([tag, group]) => ({
      tag,
      count: group.length,
    })).toSorted((a, b) => compareText(a.tag, b.tag));
  }

  /**
   * Rename a tag on every save carrying it, merging with `to` where a save
   * has both, or remove it from them when `to` is undefined. The number of
   * saves changed: 0 when no save had the tag.
   */
  async retagSaves(userId: number, from: string, to?: string): Promise<number> {
    const rows = await this.db
      .select({ article_id: saves.article_id, tags: saves.tags })
      .from(saves)
      .where(
        and(
          eq(saves.user_id, userId),
          sql`exists (select 1 from json_each(${saves.tags}) where json_each.value = ${from})`,
        ),
      );
    const updates = rows.map((row) => {
      const tags = tagsOf(row.tags).flatMap((t) => {
        if (t !== from) {
          return [t];
        }
        return to === undefined ? [] : [to];
      });
      return this.db
        .update(saves)
        .set({ tags: JSON.stringify([...new Set(tags)]) })
        .where(
          and(eq(saves.user_id, userId), eq(saves.article_id, row.article_id)),
        );
    });
    const [first, ...rest] = updates;
    if (first) {
      await this.db.batch([first, ...rest]);
    }
    return rows.length;
  }
}
