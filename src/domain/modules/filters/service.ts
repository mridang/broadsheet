/**
 * @packageDocumentation
 *
 * The filters module's service: what callers ask of it.
 */

import type { FiltersRepository } from '@/domain/modules/filters/repository';

/** The filters module. */
export class FiltersService {
  constructor(readonly store: FiltersRepository) {}

  async getSearch(
    ...args: Parameters<FiltersRepository['getSearch']>
  ): ReturnType<FiltersRepository['getSearch']> {
    return this.store.getSearch(...args);
  }

  async removeClassifier(
    ...args: Parameters<FiltersRepository['removeClassifier']>
  ): ReturnType<FiltersRepository['removeClassifier']> {
    return this.store.removeClassifier(...args);
  }

  async promptMatches(
    ...args: Parameters<FiltersRepository['promptMatches']>
  ): ReturnType<FiltersRepository['promptMatches']> {
    return this.store.promptMatches(...args);
  }

  async savePromptScores(
    ...args: Parameters<FiltersRepository['savePromptScores']>
  ): ReturnType<FiltersRepository['savePromptScores']> {
    return this.store.savePromptScores(...args);
  }

  async removeSearch(
    ...args: Parameters<FiltersRepository['removeSearch']>
  ): ReturnType<FiltersRepository['removeSearch']> {
    return this.store.removeSearch(...args);
  }

  async addSearch(
    ...args: Parameters<FiltersRepository['addSearch']>
  ): ReturnType<FiltersRepository['addSearch']> {
    return this.store.addSearch(...args);
  }

  async listSearches(
    ...args: Parameters<FiltersRepository['listSearches']>
  ): ReturnType<FiltersRepository['listSearches']> {
    return this.store.listSearches(...args);
  }

  async addClassifier(
    ...args: Parameters<FiltersRepository['addClassifier']>
  ): ReturnType<FiltersRepository['addClassifier']> {
    return this.store.addClassifier(...args);
  }

  async listClassifiers(
    ...args: Parameters<FiltersRepository['listClassifiers']>
  ): ReturnType<FiltersRepository['listClassifiers']> {
    return this.store.listClassifiers(...args);
  }
}
