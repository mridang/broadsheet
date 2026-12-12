/**
 * @packageDocumentation
 *
 * The reading module's service: what callers ask of it.
 */

import type { ReadingRepository } from '@/domain/modules/reading/repository';

/**
 * Records what a person reads and saves: tags on their saves, notes and their
 * annotations, read times, and which stories they have opened or kept.
 */
export class ReadingService {
  constructor(readonly store: ReadingRepository) {}

  /**
   * Rename a tag on every save carrying it, merging with `to` where a save
   * has both, or remove it from them when `to` is undefined. The number of
   * saves changed: 0 when no save had the tag.
   */
  async retagSaves(
    ...args: Parameters<ReadingRepository['retagSaves']>
  ): ReturnType<ReadingRepository['retagSaves']> {
    return this.store.retagSaves(...args);
  }

  /** The ids of the articles the person saved under `tag`. */
  async taggedArticleIds(
    ...args: Parameters<ReadingRepository['taggedArticleIds']>
  ): ReturnType<ReadingRepository['taggedArticleIds']> {
    return this.store.taggedArticleIds(...args);
  }

  /** A saver's note and highlights on one story, as an annotation, if they saved it. */
  async saveAnnotation(
    ...args: Parameters<ReadingRepository['saveAnnotation']>
  ): ReturnType<ReadingRepository['saveAnnotation']> {
    return this.store.saveAnnotation(...args);
  }

  /** The ids of the articles this person shares. */
  async sharedArticleIds(
    ...args: Parameters<ReadingRepository['sharedArticleIds']>
  ): ReturnType<ReadingRepository['sharedArticleIds']> {
    return this.store.sharedArticleIds(...args);
  }

  /** The tags on the person's saves, each with how many saves carry it. */
  async savedTagCounts(
    ...args: Parameters<ReadingRepository['savedTagCounts']>
  ): ReturnType<ReadingRepository['savedTagCounts']> {
    return this.store.savedTagCounts(...args);
  }

  /** Stop keeping a story. True when the person had saved it. */
  async unsaveArticle(
    ...args: Parameters<ReadingRepository['unsaveArticle']>
  ): ReturnType<ReadingRepository['unsaveArticle']> {
    return this.store.unsaveArticle(...args);
  }

  /**
   * Note how long the person spent on a story they read: the longest time
   * recorded wins, capped at {@link MAX_READ_SECONDS}. Undefined when they
   * have no read of it, else the seconds now stored.
   */
  async recordReadTime(
    ...args: Parameters<ReadingRepository['recordReadTime']>
  ): ReturnType<ReadingRepository['recordReadTime']> {
    return this.store.recordReadTime(...args);
  }

  /** Forget that the person opened a story. True when they had. */
  async markUnread(
    ...args: Parameters<ReadingRepository['markUnread']>
  ): ReturnType<ReadingRepository['markUnread']> {
    return this.store.markUnread(...args);
  }
}
