/**
 * @packageDocumentation
 *
 * The sources module's service: what callers ask of it.
 */

import type { SourcesRepository } from '@/domain/modules/sources/repository';

/** The sources module. */
export class SourcesService {
  constructor(readonly store: SourcesRepository) {}

  async sourceById(
    ...args: Parameters<SourcesRepository['sourceById']>
  ): ReturnType<SourcesRepository['sourceById']> {
    return this.store.sourceById(...args);
  }

  async clearFailures(
    ...args: Parameters<SourcesRepository['clearFailures']>
  ): ReturnType<SourcesRepository['clearFailures']> {
    return this.store.clearFailures(...args);
  }

  async recordFetch(
    ...args: Parameters<SourcesRepository['recordFetch']>
  ): ReturnType<SourcesRepository['recordFetch']> {
    return this.store.recordFetch(...args);
  }

  async recordDetails(
    ...args: Parameters<SourcesRepository['recordDetails']>
  ): ReturnType<SourcesRepository['recordDetails']> {
    return this.store.recordDetails(...args);
  }
}
