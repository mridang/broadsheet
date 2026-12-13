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

  /**
   * Stop following several of the person's feeds at once. Returns how many
   * there were to remove.
   */
  async removeFeeds(
    ...args: Parameters<SubscriptionsRepository['removeFeeds']>
  ): ReturnType<SubscriptionsRepository['removeFeeds']> {
    return this.store.removeFeeds(...args);
  }
  /** Stop following a feed. True when there was one to remove. */
  async removeFeed(
    ...args: Parameters<SubscriptionsRepository['removeFeed']>
  ): ReturnType<SubscriptionsRepository['removeFeed']> {
    return this.store.removeFeed(...args);
  }
  /** The ids of everyone who follows at least one feed. */
  async readerIds(
    ...args: Parameters<SubscriptionsRepository['readerIds']>
  ): ReturnType<SubscriptionsRepository['readerIds']> {
    return this.store.readerIds(...args);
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
