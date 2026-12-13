/**
 * @packageDocumentation
 *
 * What callers ask of the recommendations module: feeds put forward for everyone, and the curator's decision on each. Each method is one thing a caller wants done, answered by the module's repository, so a caller never touches the table.
 */

import type { RecommendationsRepository } from '@/domain/modules/recommendations/repository';

/** The one way into the recommendations module's data. It adds no rules of its own yet. */
export class RecommendationsService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: RecommendationsRepository) {}

  /** Put a feed forward for everyone; it waits for a curator. */
  async addRecommendation(
    ...args: Parameters<RecommendationsRepository['addRecommendation']>
  ): ReturnType<RecommendationsRepository['addRecommendation']> {
    return this.store.addRecommendation(...args);
  }

  /** Recommendations with this status: approved ones last decided first, others newest first. */
  async listRecommendations(
    ...args: Parameters<RecommendationsRepository['listRecommendations']>
  ): ReturnType<RecommendationsRepository['listRecommendations']> {
    return this.store.listRecommendations(...args);
  }

  /** Approve or decline a recommendation; undefined when there is none. */
  async decideRecommendation(
    ...args: Parameters<RecommendationsRepository['decideRecommendation']>
  ): ReturnType<RecommendationsRepository['decideRecommendation']> {
    return this.store.decideRecommendation(...args);
  }
}
