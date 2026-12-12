/**
 * @packageDocumentation
 *
 * The filters module's data access: the queries that read and write only its own
 * tables.
 */

import { and, desc, eq, isNull } from 'drizzle-orm';
import { classifiers, promptScores, savedSearches } from '@/domain/db/schema';

import type { Database } from '@/domain/db/client';

import type {
  Classifier,
  ClassifierInput,
  SavedSearch,
} from '@/domain/modules/filters/model';

/** Reads and writes the tables of the filters module. */
export class FiltersRepository {
  constructor(readonly db: Database) {}

  /** The person's saved searches, newest first. */
  async listSearches(userId: number): Promise<SavedSearch[]> {
    return this.db
      .select()
      .from(savedSearches)
      .where(eq(savedSearches.user_id, userId))
      .orderBy(desc(savedSearches.created_at), desc(savedSearches.id));
  }

  /** The person's saved search with this id, or undefined. */
  async getSearch(
    userId: number,
    id: number,
  ): Promise<SavedSearch | undefined> {
    return this.db.query.savedSearches.findFirst({
      where: and(eq(savedSearches.id, id), eq(savedSearches.user_id, userId)),
    });
  }

  /**
   * Save a search, or find the same one saved before. `created` says which.
   */
  async addSearch(
    userId: number,
    query: string,
    feedId: number | null,
  ): Promise<{ search: SavedSearch; created: boolean }> {
    const same = and(
      eq(savedSearches.user_id, userId),
      eq(savedSearches.query, query),
      feedId === null
        ? isNull(savedSearches.feed_id)
        : eq(savedSearches.feed_id, feedId),
    );
    const existing = await this.db.query.savedSearches.findFirst({
      where: same,
    });
    if (existing) {
      return { search: existing, created: false };
    }
    const [search] = await this.db
      .insert(savedSearches)
      .values({ user_id: userId, query, feed_id: feedId })
      .returning();
    return { search: search!, created: true };
  }

  /** Forget a saved search. True when there was one to remove. */
  async removeSearch(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(savedSearches)
      .where(and(eq(savedSearches.id, id), eq(savedSearches.user_id, userId)))
      .returning({ id: savedSearches.id });
    return removed.length > 0;
  }

  /** The person's classifiers, newest first. */
  async listClassifiers(userId: number): Promise<Classifier[]> {
    return this.db
      .select()
      .from(classifiers)
      .where(eq(classifiers.user_id, userId))
      .orderBy(desc(classifiers.created_at), desc(classifiers.id));
  }

  /**
   * Train the paper. A classifier for the same kind, value and scope replaces
   * the score of the one already there; `created` says whether it is new.
   */
  async addClassifier(
    userId: number,
    input: ClassifierInput,
  ): Promise<{ readonly classifier: Classifier; readonly created: boolean }> {
    const existing = await this.db.query.classifiers.findFirst({
      where: and(
        eq(classifiers.user_id, userId),
        eq(classifiers.kind, input.kind),
        eq(classifiers.value, input.value),
        input.scope_feed_id === undefined
          ? isNull(classifiers.scope_feed_id)
          : eq(classifiers.scope_feed_id, input.scope_feed_id),
        input.scope_section_id === undefined
          ? isNull(classifiers.scope_section_id)
          : eq(classifiers.scope_section_id, input.scope_section_id),
        eq(classifiers.is_regex, input.is_regex ? 1 : 0),
      ),
    });
    if (existing) {
      const [row] = await this.db
        .update(classifiers)
        .set({ score: input.score })
        .where(eq(classifiers.id, existing.id))
        .returning();
      return { classifier: row!, created: false };
    }
    const { is_regex, ...rest } = input;
    const [row] = await this.db
      .insert(classifiers)
      .values({ user_id: userId, ...rest, is_regex: is_regex ? 1 : 0 })
      .returning();
    return { classifier: row!, created: true };
  }

  /** Forget a classifier. True when the person had one with this id. */
  async removeClassifier(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(classifiers)
      .where(and(eq(classifiers.id, id), eq(classifiers.user_id, userId)))
      .returning({ id: classifiers.id });
    return removed.length > 0;
  }

  /** Keep the AI's answers for one prompt classifier, one row per story. */
  async savePromptScores(
    userId: number,
    classifierId: number,
    matches: ReadonlyMap<number, boolean>,
  ): Promise<void> {
    const inserts = Array.from(matches, ([articleId, matched]) =>
      this.db
        .insert(promptScores)
        .values({
          classifier_id: classifierId,
          article_id: articleId,
          user_id: userId,
          matched: matched ? 1 : 0,
        })
        .onConflictDoNothing(),
    );
    const [first, ...rest] = inserts;
    if (first) {
      await this.db.batch([first, ...rest]);
    }
  }

  /** The person's prompt classifiers each story matched, by article id. */
  async promptMatches(userId: number): Promise<Map<number, Set<number>>> {
    const rows = await this.db
      .select({
        article_id: promptScores.article_id,
        classifier_id: promptScores.classifier_id,
      })
      .from(promptScores)
      .where(
        and(eq(promptScores.user_id, userId), eq(promptScores.matched, 1)),
      );
    return new Map(
      Array.from(
        Map.groupBy(rows, (r) => r.article_id),
        ([articleId, group]): [number, Set<number>] => [
          articleId,
          new Set(group.map((r) => r.classifier_id)),
        ],
      ),
    );
  }
}
