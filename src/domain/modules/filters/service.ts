/**
 * @packageDocumentation
 *
 * What callers ask of the filters module: a person's classifiers, saved searches and prompt scores. Each method is one thing a
 * caller wants done, answered by the module's repository, so a caller never
 * touches the tables.
 */

import type { FiltersRepository } from '@/domain/modules/filters/repository';

/** The one way into the filters module's data. It adds no rules of its own yet. */
export class FiltersService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: FiltersRepository) {}

  /** The person's saved search with this id, or undefined. */
  async getSearch(
    ...args: Parameters<FiltersRepository['getSearch']>
  ): ReturnType<FiltersRepository['getSearch']> {
    return this.store.getSearch(...args);
  }

  /** Forget a classifier. True when the person had one with this id. */
  async removeClassifier(
    ...args: Parameters<FiltersRepository['removeClassifier']>
  ): ReturnType<FiltersRepository['removeClassifier']> {
    return this.store.removeClassifier(...args);
  }

  /** The person's prompt classifiers each story matched, by article id. */
  async promptMatches(
    ...args: Parameters<FiltersRepository['promptMatches']>
  ): ReturnType<FiltersRepository['promptMatches']> {
    return this.store.promptMatches(...args);
  }

  /** Keep the AI's answers for one prompt classifier, one row per story. */
  async savePromptScores(
    ...args: Parameters<FiltersRepository['savePromptScores']>
  ): ReturnType<FiltersRepository['savePromptScores']> {
    return this.store.savePromptScores(...args);
  }

  /** Forget a saved search. True when there was one to remove. */
  async removeSearch(
    ...args: Parameters<FiltersRepository['removeSearch']>
  ): ReturnType<FiltersRepository['removeSearch']> {
    return this.store.removeSearch(...args);
  }

  /**
   * Save a search, or find the same one saved before. `created` says which.
   */
  async addSearch(
    ...args: Parameters<FiltersRepository['addSearch']>
  ): ReturnType<FiltersRepository['addSearch']> {
    return this.store.addSearch(...args);
  }

  /** The person's saved searches, newest first. */
  async listSearches(
    ...args: Parameters<FiltersRepository['listSearches']>
  ): ReturnType<FiltersRepository['listSearches']> {
    return this.store.listSearches(...args);
  }

  /**
   * Train the paper. A classifier for the same kind, value and scope replaces
   * the score of the one already there; `created` says whether it is new.
   */
  async addClassifier(
    ...args: Parameters<FiltersRepository['addClassifier']>
  ): ReturnType<FiltersRepository['addClassifier']> {
    return this.store.addClassifier(...args);
  }

  /** The person's classifiers, newest first. */
  async listClassifiers(
    ...args: Parameters<FiltersRepository['listClassifiers']>
  ): ReturnType<FiltersRepository['listClassifiers']> {
    return this.store.listClassifiers(...args);
  }
}
