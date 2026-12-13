/**
 * @packageDocumentation
 *
 * The subscriptions module's data access: the queries that read and write only its own
 * tables.
 */

import { and, asc, eq, notInArray } from 'drizzle-orm';
import { subscriptionSections, subscriptions } from '@/domain/db/schema';

import type { Database } from '@/domain/db/client';

/** Reads and writes the tables of the subscriptions module. */
export class SubscriptionsRepository {
  constructor(readonly db: Database) {}

  /** Stop following a feed. True when there was one to remove. */
  async removeFeed(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(subscriptions)
      .where(and(eq(subscriptions.id, id), eq(subscriptions.user_id, userId)))
      .returning({ id: subscriptions.id });
    if (removed.length > 0) {
      await this.db
        .delete(subscriptionSections)
        .where(eq(subscriptionSections.subscription_id, id));
    }
    return removed.length > 0;
  }
  /**
   * Stop following several of the person's feeds at once. Returns how many
   * there were to remove.
   */
  async removeFeeds(userId: number, ids: readonly number[]): Promise<number> {
    return [...new Set(ids)].reduce(async (previous, id) => {
      const removed = await previous;
      return (await this.removeFeed(userId, id)) ? removed + 1 : removed;
    }, Promise.resolve(0));
  }
  /**
   * Fold one source into another that turned out to be the same feed: each
   * follower of `from` follows `into` (keeping their own settings), unless they
   * already did. `from` keeps its stories and, followed by nobody, is no longer
   * fetched.
   */
  async mergeSource(from: number, into: number): Promise<void> {
    const already = this.db
      .select({ user: subscriptions.user_id })
      .from(subscriptions)
      .where(eq(subscriptions.source_id, into));
    await this.db.batch([
      this.db
        .update(subscriptions)
        .set({ source_id: into })
        .where(
          and(
            eq(subscriptions.source_id, from),
            notInArray(subscriptions.user_id, already),
          ),
        ),
      this.db.delete(subscriptions).where(eq(subscriptions.source_id, from)),
    ]);
  }
  /** The ids of everyone who follows at least one feed. */
  async readerIds(): Promise<number[]> {
    const rows = await this.db
      .selectDistinct({ id: subscriptions.user_id })
      .from(subscriptions)
      .orderBy(asc(subscriptions.user_id));
    return rows.map((r) => r.id);
  }
}
