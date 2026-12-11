/**
 * @packageDocumentation
 *
 * The subscriptions module's service: what callers ask of it.
 */

import type { SubscriptionsRepository } from '@/domain/modules/subscriptions/repository';

/** The subscriptions module. */
export class SubscriptionsService {
  constructor(readonly store: SubscriptionsRepository) {}

  async getSection(
    ...args: Parameters<SubscriptionsRepository['getSection']>
  ): ReturnType<SubscriptionsRepository['getSection']> {
    return this.store.getSection(...args);
  }

  async addSection(
    ...args: Parameters<SubscriptionsRepository['addSection']>
  ): ReturnType<SubscriptionsRepository['addSection']> {
    return this.store.addSection(...args);
  }

  async updateSection(
    ...args: Parameters<SubscriptionsRepository['updateSection']>
  ): ReturnType<SubscriptionsRepository['updateSection']> {
    return this.store.updateSection(...args);
  }

  async canNestUnder(
    ...args: Parameters<SubscriptionsRepository['canNestUnder']>
  ): ReturnType<SubscriptionsRepository['canNestUnder']> {
    return this.store.canNestUnder(...args);
  }

  async removeFeeds(
    ...args: Parameters<SubscriptionsRepository['removeFeeds']>
  ): ReturnType<SubscriptionsRepository['removeFeeds']> {
    return this.store.removeFeeds(...args);
  }

  async decideRecommendation(
    ...args: Parameters<SubscriptionsRepository['decideRecommendation']>
  ): ReturnType<SubscriptionsRepository['decideRecommendation']> {
    return this.store.decideRecommendation(...args);
  }

  async addRecommendation(
    ...args: Parameters<SubscriptionsRepository['addRecommendation']>
  ): ReturnType<SubscriptionsRepository['addRecommendation']> {
    return this.store.addRecommendation(...args);
  }

  async removeFeed(
    ...args: Parameters<SubscriptionsRepository['removeFeed']>
  ): ReturnType<SubscriptionsRepository['removeFeed']> {
    return this.store.removeFeed(...args);
  }

  async listSections(
    ...args: Parameters<SubscriptionsRepository['listSections']>
  ): ReturnType<SubscriptionsRepository['listSections']> {
    return this.store.listSections(...args);
  }

  async readerIds(
    ...args: Parameters<SubscriptionsRepository['readerIds']>
  ): ReturnType<SubscriptionsRepository['readerIds']> {
    return this.store.readerIds(...args);
  }

  async listRecommendations(
    ...args: Parameters<SubscriptionsRepository['listRecommendations']>
  ): ReturnType<SubscriptionsRepository['listRecommendations']> {
    return this.store.listRecommendations(...args);
  }

  async mergeSource(
    ...args: Parameters<SubscriptionsRepository['mergeSource']>
  ): ReturnType<SubscriptionsRepository['mergeSource']> {
    return this.store.mergeSource(...args);
  }
}
