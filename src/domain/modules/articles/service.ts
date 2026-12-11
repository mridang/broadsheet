/**
 * @packageDocumentation
 *
 * The articles module's service: what callers ask of it.
 */

import type { ArticlesRepository } from '@/domain/modules/articles/repository';

/** The articles module. */
export class ArticlesService {
  constructor(readonly store: ArticlesRepository) {}

  async writeWindowClusters(
    ...args: Parameters<ArticlesRepository['writeWindowClusters']>
  ): ReturnType<ArticlesRepository['writeWindowClusters']> {
    return this.store.writeWindowClusters(...args);
  }

  async expireClusters(
    ...args: Parameters<ArticlesRepository['expireClusters']>
  ): ReturnType<ArticlesRepository['expireClusters']> {
    return this.store.expireClusters(...args);
  }

  async setBodyText(
    ...args: Parameters<ArticlesRepository['setBodyText']>
  ): ReturnType<ArticlesRepository['setBodyText']> {
    return this.store.setBodyText(...args);
  }

  async articleTitles(
    ...args: Parameters<ArticlesRepository['articleTitles']>
  ): ReturnType<ArticlesRepository['articleTitles']> {
    return this.store.articleTitles(...args);
  }

  async articlesByIds(
    ...args: Parameters<ArticlesRepository['articlesByIds']>
  ): ReturnType<ArticlesRepository['articlesByIds']> {
    return this.store.articlesByIds(...args);
  }

  sourceArticles(
    ...args: Parameters<ArticlesRepository['sourceArticles']>
  ): ReturnType<ArticlesRepository['sourceArticles']> {
    return this.store.sourceArticles(...args);
  }

  async sourceCounts(
    ...args: Parameters<ArticlesRepository['sourceCounts']>
  ): ReturnType<ArticlesRepository['sourceCounts']> {
    return this.store.sourceCounts(...args);
  }

  async editionsForSource(
    ...args: Parameters<ArticlesRepository['editionsForSource']>
  ): ReturnType<ArticlesRepository['editionsForSource']> {
    return this.store.editionsForSource(...args);
  }

  async writeClusters(
    ...args: Parameters<ArticlesRepository['writeClusters']>
  ): ReturnType<ArticlesRepository['writeClusters']> {
    return this.store.writeClusters(...args);
  }

  async matchingArticleIds(
    ...args: Parameters<ArticlesRepository['matchingArticleIds']>
  ): ReturnType<ArticlesRepository['matchingArticleIds']> {
    return this.store.matchingArticleIds(...args);
  }
}
