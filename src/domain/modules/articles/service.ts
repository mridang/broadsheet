/**
 * @packageDocumentation
 *
 * What callers ask of the articles module: the articles and the clusters they belong to. Each method is one thing a
 * caller wants done, answered by the module's repository, so a caller never
 * touches the tables.
 */

import type { ArticlesRepository } from '@/domain/modules/articles/repository';

/** The one way into the articles module's data. It adds no rules of its own yet. */
export class ArticlesService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: ArticlesRepository) {}

  /**
   * Replace the clusters of the editions from `from` to `to`: every article
   * of them leaves its cluster, those clusters go, and each group becomes a
   * new cluster dated `to`.
   */
  async writeWindowClusters(
    ...args: Parameters<ArticlesRepository['writeWindowClusters']>
  ): ReturnType<ArticlesRepository['writeWindowClusters']> {
    return this.store.writeWindowClusters(...args);
  }

  /**
   * Forget the clusters dated before `before` (YYYY-MM-DD): their members
   * belong to none. Returns how many clusters went.
   */
  async expireClusters(
    ...args: Parameters<ArticlesRepository['expireClusters']>
  ): ReturnType<ArticlesRepository['expireClusters']> {
    return this.store.expireClusters(...args);
  }

  /**
   * Keep the text fetched for an article later; blank records that its page
   * held none, so it is not fetched again.
   */
  async setBodyText(
    ...args: Parameters<ArticlesRepository['setBodyText']>
  ): ReturnType<ArticlesRepository['setBodyText']> {
    return this.store.setBodyText(...args);
  }

  /** The titles of these articles, by id; ids with no article are left out. */
  async articleTitles(
    ...args: Parameters<ArticlesRepository['articleTitles']>
  ): ReturnType<ArticlesRepository['articleTitles']> {
    return this.store.articleTitles(...args);
  }

  /** The articles with these ids, in no particular order. */
  async articlesByIds(
    ...args: Parameters<ArticlesRepository['articlesByIds']>
  ): ReturnType<ArticlesRepository['articlesByIds']> {
    return this.store.articlesByIds(...args);
  }

  /** The articles a source published in one edition, newest first. */
  sourceArticles(
    ...args: Parameters<ArticlesRepository['sourceArticles']>
  ): ReturnType<ArticlesRepository['sourceArticles']> {
    return this.store.sourceArticles(...args);
  }

  /**
   * How many stories each of these sources published in editions from
   * `since` (YYYY-MM-DD) on, by source id; absent sources published none.
   */
  async sourceCounts(
    ...args: Parameters<ArticlesRepository['sourceCounts']>
  ): ReturnType<ArticlesRepository['sourceCounts']> {
    return this.store.sourceCounts(...args);
  }

  /** Distinct edition dates that already exist for a single source. */
  async editionsForSource(
    ...args: Parameters<ArticlesRepository['editionsForSource']>
  ): ReturnType<ArticlesRepository['editionsForSource']> {
    return this.store.editionsForSource(...args);
  }

  /**
   * Replace one edition's clusters: each group of article ids becomes a
   * cluster its members point at, and every other article of the edition
   * belongs to none.
   */
  async writeClusters(
    ...args: Parameters<ArticlesRepository['writeClusters']>
  ): ReturnType<ArticlesRepository['writeClusters']> {
    return this.store.writeClusters(...args);
  }

  /** The ids of the articles of `edition` whose text holds every word of `q`. */
  async matchingArticleIds(
    ...args: Parameters<ArticlesRepository['matchingArticleIds']>
  ): ReturnType<ArticlesRepository['matchingArticleIds']> {
    return this.store.matchingArticleIds(...args);
  }
}
