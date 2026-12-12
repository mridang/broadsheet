/**
 * @packageDocumentation
 *
 * What callers ask of the subscriptions module: the feeds a person follows and the sections they file them under. Each method is one thing a
 * caller wants done, answered by the module's repository, so a caller never
 * touches the tables.
 */

import type { SubscriptionsRepository } from '@/domain/modules/subscriptions/repository';

/** The one way into the subscriptions module's data. It adds no rules of its own yet. */
export class SubscriptionsService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: SubscriptionsRepository) {}

  /** The person's section with this id, or undefined when it is not theirs. */
  async getSection(
    ...args: Parameters<SubscriptionsRepository['getSection']>
  ): ReturnType<SubscriptionsRepository['getSection']> {
    return this.store.getSection(...args);
  }

  /**
   * Add a section, under `parentId` when given; without a position it goes
   * after its siblings.
   */
  async addSection(
    ...args: Parameters<SubscriptionsRepository['addSection']>
  ): ReturnType<SubscriptionsRepository['addSection']> {
    return this.store.addSection(...args);
  }

  /**
   * Rename, reorder or move a section under another. Undefined when it is not
   * the person's. Checking that a new parent is theirs and not the section or
   * one under it is {@link canNestUnder}'s job.
   */
  async updateSection(
    ...args: Parameters<SubscriptionsRepository['updateSection']>
  ): ReturnType<SubscriptionsRepository['updateSection']> {
    return this.store.updateSection(...args);
  }

  /**
   * Whether section `id` (undefined for a new one) may nest under `parentId`:
   * the parent is the person's, and is neither the section nor one nested
   * under it.
   */
  async canNestUnder(
    ...args: Parameters<SubscriptionsRepository['canNestUnder']>
  ): ReturnType<SubscriptionsRepository['canNestUnder']> {
    return this.store.canNestUnder(...args);
  }

  /**
   * Stop following several of the person's feeds at once. Returns how many
   * there were to remove.
   */
  async removeFeeds(
    ...args: Parameters<SubscriptionsRepository['removeFeeds']>
  ): ReturnType<SubscriptionsRepository['removeFeeds']> {
    return this.store.removeFeeds(...args);
  }

  /** Approve or decline a recommendation; undefined when there is none. */
  async decideRecommendation(
    ...args: Parameters<SubscriptionsRepository['decideRecommendation']>
  ): ReturnType<SubscriptionsRepository['decideRecommendation']> {
    return this.store.decideRecommendation(...args);
  }

  /** Put a feed forward for everyone; it waits for a curator. */
  async addRecommendation(
    ...args: Parameters<SubscriptionsRepository['addRecommendation']>
  ): ReturnType<SubscriptionsRepository['addRecommendation']> {
    return this.store.addRecommendation(...args);
  }

  /** Stop following a feed. True when there was one to remove. */
  async removeFeed(
    ...args: Parameters<SubscriptionsRepository['removeFeed']>
  ): ReturnType<SubscriptionsRepository['removeFeed']> {
    return this.store.removeFeed(...args);
  }

  /**
   * The person's sections, in the order they go down the page: each section
   * by position, followed by the sections nested under it.
   */
  async listSections(
    ...args: Parameters<SubscriptionsRepository['listSections']>
  ): ReturnType<SubscriptionsRepository['listSections']> {
    return this.store.listSections(...args);
  }

  /** The ids of everyone who follows at least one feed. */
  async readerIds(
    ...args: Parameters<SubscriptionsRepository['readerIds']>
  ): ReturnType<SubscriptionsRepository['readerIds']> {
    return this.store.readerIds(...args);
  }

  /** Recommendations with this status: approved ones last decided first, others newest first. */
  async listRecommendations(
    ...args: Parameters<SubscriptionsRepository['listRecommendations']>
  ): ReturnType<SubscriptionsRepository['listRecommendations']> {
    return this.store.listRecommendations(...args);
  }

  /**
   * Fold one source into another that turned out to be the same feed: each
   * follower of `from` follows `into` (keeping their own settings), unless they
   * already did. `from` keeps its stories and, followed by nobody, is no longer
   * fetched.
   */
  async mergeSource(
    ...args: Parameters<SubscriptionsRepository['mergeSource']>
  ): ReturnType<SubscriptionsRepository['mergeSource']> {
    return this.store.mergeSource(...args);
  }

  /**
   * An address as it is compared to find a feed already followed: the scheme,
   * a leading `www.`, the fragment and a trailing slash do not tell feeds apart.
   * An empty string means there is nothing to compare, so it matches nothing.
   *
   * @param address - the address to reduce for comparison, if any
   * @returns the comparable form, or an empty string for none or a non-address
   */
  comparable(address?: string | null): string {
    if (!address) {
      return '';
    }
    try {
      const url = new URL(address.trim());
      const path = trimTrailingSlashes(url.pathname);
      return `${url.hostname.replace(COMPARABLE_PATTERN, '')}${url.port}${path}${url.search}`.toLowerCase();
    } catch {
      return '';
    }
  }
}

const COMPARABLE_PATTERN = /^www\./u;

/** Drops the trailing slashes; same as `.replace(/\/+$/, '')`, in linear time. */
function trimTrailingSlashes(text: string): string {
  const parts = text.split('/');
  return parts
    .slice(0, parts.findLastIndex((part) => part !== '') + 1)
    .join('/');
}
