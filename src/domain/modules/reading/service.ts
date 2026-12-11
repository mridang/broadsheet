/**
 * @packageDocumentation
 *
 * The reading module's service: what callers ask of it.
 */

import type { ReadingRepository } from '@/domain/modules/reading/repository';

/** The reading module. */
export class ReadingService {
  constructor(readonly store: ReadingRepository) {}

  async retagSaves(
    ...args: Parameters<ReadingRepository['retagSaves']>
  ): ReturnType<ReadingRepository['retagSaves']> {
    return this.store.retagSaves(...args);
  }

  async taggedArticleIds(
    ...args: Parameters<ReadingRepository['taggedArticleIds']>
  ): ReturnType<ReadingRepository['taggedArticleIds']> {
    return this.store.taggedArticleIds(...args);
  }

  async saveAnnotation(
    ...args: Parameters<ReadingRepository['saveAnnotation']>
  ): ReturnType<ReadingRepository['saveAnnotation']> {
    return this.store.saveAnnotation(...args);
  }

  async sharedArticleIds(
    ...args: Parameters<ReadingRepository['sharedArticleIds']>
  ): ReturnType<ReadingRepository['sharedArticleIds']> {
    return this.store.sharedArticleIds(...args);
  }

  async savedTagCounts(
    ...args: Parameters<ReadingRepository['savedTagCounts']>
  ): ReturnType<ReadingRepository['savedTagCounts']> {
    return this.store.savedTagCounts(...args);
  }

  async unsaveArticle(
    ...args: Parameters<ReadingRepository['unsaveArticle']>
  ): ReturnType<ReadingRepository['unsaveArticle']> {
    return this.store.unsaveArticle(...args);
  }

  async recordReadTime(
    ...args: Parameters<ReadingRepository['recordReadTime']>
  ): ReturnType<ReadingRepository['recordReadTime']> {
    return this.store.recordReadTime(...args);
  }

  async markUnread(
    ...args: Parameters<ReadingRepository['markUnread']>
  ): ReturnType<ReadingRepository['markUnread']> {
    return this.store.markUnread(...args);
  }
}
