/**
 * @packageDocumentation
 *
 * The sources module's service: what callers ask of it.
 */

import type { SourcesRepository } from '@/domain/modules/sources/repository';

/** The sources module. */
export class SourcesService {
  constructor(readonly store: SourcesRepository) {}

  /** A source by its id. */
  async sourceById(
    ...args: Parameters<SourcesRepository['sourceById']>
  ): ReturnType<SourcesRepository['sourceById']> {
    return this.store.sourceById(...args);
  }

  /** Forget a source's failures so the next fetch starts clean. */
  async clearFailures(
    ...args: Parameters<SourcesRepository['clearFailures']>
  ): ReturnType<SourcesRepository['clearFailures']> {
    return this.store.clearFailures(...args);
  }

  /**
   * Note how a fetch of a source went: a success clears the error and the
   * failure count, a failure records why and counts it.
   */
  async recordFetch(
    ...args: Parameters<SourcesRepository['recordFetch']>
  ): ReturnType<SourcesRepository['recordFetch']> {
    return this.store.recordFetch(...args);
  }

  /**
   * Store what a feed says about itself. Its own title replaces none, but never
   * a title someone else gave the source.
   */
  async recordDetails(
    ...args: Parameters<SourcesRepository['recordDetails']>
  ): ReturnType<SourcesRepository['recordDetails']> {
    return this.store.recordDetails(...args);
  }
}
