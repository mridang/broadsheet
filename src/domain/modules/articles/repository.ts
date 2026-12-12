/**
 * @packageDocumentation
 *
 * The articles module's data access: the queries that read and write only its own
 * tables.
 */

import { and, desc, eq, gte, inArray, lte, lt, sql } from 'drizzle-orm';
import { articles, clusters } from '@/domain/db/schema';

import {
  ArticleChunks,
  ArticleSearch,
  IN_CHUNK,
} from '@/domain/modules/articles/model';
import type { Database } from '@/domain/db/client';

import type { Article } from '@/domain/modules/articles/model';

const chunks = new ArticleChunks();

const search = new ArticleSearch();

/** Reads and writes the tables of the articles module. */
export class ArticlesRepository {
  constructor(readonly db: Database) {}

  /** The articles a source published in one edition, newest first. */
  sourceArticles(sourceId: number, edition: string) {
    return this.db
      .select()
      .from(articles)
      .where(
        and(eq(articles.source_id, sourceId), eq(articles.edition, edition)),
      )
      .orderBy(desc(articles.published_at), desc(articles.id));
  }

  /** Distinct edition dates that already exist for a single source. */
  async editionsForSource(sourceId: number): Promise<string[]> {
    const rows = await this.db
      .selectDistinct({ edition: articles.edition })
      .from(articles)
      .where(eq(articles.source_id, sourceId));
    return rows
      .map((r) => r.edition)
      .filter((event): event is string => !!event);
  }

  /**
   * Keep the text fetched for an article later; blank records that its page
   * held none, so it is not fetched again.
   */
  async setBodyText(id: number, text: string, image?: string): Promise<void> {
    await this.db
      .update(articles)
      .set({ body_text: text, ...(image ? { image } : {}) })
      .where(eq(articles.id, id));
  }

  /**
   * Replace one edition's clusters: each group of article ids becomes a
   * cluster its members point at, and every other article of the edition
   * belongs to none.
   */
  async writeClusters(
    edition: string,
    groups: readonly (readonly number[])[],
  ): Promise<void> {
    return this.writeWindowClusters(edition, edition, groups);
  }

  /**
   * Replace the clusters of the editions from `from` to `to`: every article
   * of them leaves its cluster, those clusters go, and each group becomes a
   * new cluster dated `to`.
   */
  async writeWindowClusters(
    from: string,
    to: string,
    groups: readonly (readonly number[])[],
  ): Promise<void> {
    const window = and(gte(articles.edition, from), lte(articles.edition, to));
    await this.db.batch([
      this.db.update(articles).set({ cluster_id: null }).where(window),
      this.db
        .delete(clusters)
        .where(and(gte(clusters.edition, from), lte(clusters.edition, to))),
    ]);
    // eslint-disable-next-line functional/no-loop-statements -- each cluster is inserted and then its members are pointed at it, one cluster after another
    for (const group of groups) {
      const [cluster] = await this.db
        .insert(clusters)
        .values({ edition: to })
        .returning({ id: clusters.id });
      if (!cluster) {
        continue;
      }
      // eslint-disable-next-line functional/no-loop-statements -- the members are updated chunk by chunk, so the awaits must run in order
      for (const ids of chunks.cut(group, IN_CHUNK)) {
        await this.db
          .update(articles)
          .set({ cluster_id: cluster.id })
          .where(inArray(articles.id, ids));
      }
    }
  }

  /**
   * Forget the clusters dated before `before` (YYYY-MM-DD): their members
   * belong to none. Returns how many clusters went.
   */
  async expireClusters(before: string): Promise<number> {
    const old = this.db
      .select({ id: clusters.id })
      .from(clusters)
      .where(lt(clusters.edition, before));
    await this.db
      .update(articles)
      .set({ cluster_id: null })
      .where(inArray(articles.cluster_id, old));
    const gone = await this.db
      .delete(clusters)
      .where(lt(clusters.edition, before))
      .returning({ id: clusters.id });
    return gone.length;
  }

  /** The articles with these ids, in no particular order. */
  async articlesByIds(ids: readonly number[]): Promise<Article[]> {
    const rows = await Promise.all(
      chunks
        .cut([...new Set(ids)], IN_CHUNK)
        .map(async (part) =>
          this.db.select().from(articles).where(inArray(articles.id, part)),
        ),
    );
    return rows.flat();
  }

  /** The ids of the articles of `edition` whose text holds every word of `q`. */
  async matchingArticleIds(edition: string, q: string): Promise<Set<number>> {
    const match = search.ftsQuery(q);
    if (!match) {
      return new Set();
    }
    const rows = await this.db
      .select({ id: articles.id })
      .from(articles)
      .where(
        and(
          eq(articles.edition, edition),
          sql`${articles.id} IN (SELECT rowid FROM articles_fts WHERE articles_fts MATCH ${match})`,
        ),
      );
    return new Set(rows.map((r) => r.id));
  }

  /** The titles of these articles, by id; ids with no article are left out. */
  async articleTitles(
    ids: readonly number[],
  ): Promise<Map<number, string | null>> {
    if (ids.length === 0) {
      return new Map<number, string | null>();
    }
    const rows = await this.db
      .select({ id: articles.id, title: articles.title })
      .from(articles)
      .where(inArray(articles.id, [...new Set(ids)]));
    return new Map(rows.map((r) => [r.id, r.title]));
  }

  /**
   * How many stories each of these sources published in editions from
   * `since` (YYYY-MM-DD) on, by source id; absent sources published none.
   */
  async sourceCounts(
    sourceIds: readonly number[],
    since: string,
  ): Promise<Map<number, number>> {
    const chunked = await Promise.all(
      chunks.cut([...new Set(sourceIds)], IN_CHUNK).map(async (part) =>
        this.db
          .select({ id: articles.source_id, n: sql<number>`count(*)` })
          .from(articles)
          .where(
            and(
              inArray(articles.source_id, part),
              gte(articles.edition, since),
            ),
          )
          .groupBy(articles.source_id),
      ),
    );
    return new Map(chunked.flat().map((r) => [r.id, r.n]));
  }
}
