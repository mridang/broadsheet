/**
 * @packageDocumentation
 *
 * The subscriptions module's data access: the queries that read and write only its own
 * tables.
 */

import { and, asc, desc, eq, notInArray, sql } from 'drizzle-orm';
import {
  feedRecommendations,
  sections,
  subscriptionSections,
  subscriptions,
} from '@/domain/db/schema';

import { treeOrder } from '@/domain/shared/shapes';
import type { Database } from '@/domain/db/client';

import type {
  FeedRecommendation,
  Section,
  SectionChanges,
} from '@/domain/shared/shapes';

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
    // eslint-disable-next-line functional/no-let -- counts as each feed is removed in turn
    let removed = 0;
    // eslint-disable-next-line functional/no-loop-statements -- feeds are removed one after another, so the awaits must run in order
    for (const id of new Set(ids)) {
      if (await this.removeFeed(userId, id)) {
        removed++;
      }
    }
    return removed;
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

  /**
   * The person's sections, in the order they go down the page: each section
   * by position, followed by the sections nested under it.
   */
  async listSections(userId: number): Promise<Section[]> {
    const rows = await this.db
      .select()
      .from(sections)
      .where(eq(sections.user_id, userId))
      .orderBy(asc(sections.position), asc(sections.id));
    return treeOrder(rows);
  }

  /** The person's section with this id, or undefined when it is not theirs. */
  async getSection(userId: number, id: number): Promise<Section | undefined> {
    return this.db.query.sections.findFirst({
      where: and(eq(sections.id, id), eq(sections.user_id, userId)),
    });
  }

  /**
   * Add a section, under `parentId` when given; without a position it goes
   * after its siblings.
   */
  async addSection(
    userId: number,
    name: string,
    position?: number,
    parentId: number | null = null,
  ): Promise<Section> {
    const existing =
      position === undefined ? await this.listSections(userId) : [];
    const at =
      position ??
      existing
        .filter((s) => s.parent_id === parentId)
        .reduce((last, s) => Math.max(last, s.position + 1), 0);
    const rows = await this.db
      .insert(sections)
      .values({ user_id: userId, name, position: at, parent_id: parentId })
      .returning();
    return rows[0]!;
  }

  /**
   * Rename, reorder or move a section under another. Undefined when it is not
   * the person's. Checking that a new parent is theirs and not the section or
   * one under it is {@link canNestUnder}'s job.
   */
  async updateSection(
    userId: number,
    id: number,
    changes: SectionChanges,
  ): Promise<Section | undefined> {
    if (Object.values(changes).some((v) => v !== undefined)) {
      await this.db
        .update(sections)
        .set(changes)
        .where(and(eq(sections.id, id), eq(sections.user_id, userId)));
    }
    return this.getSection(userId, id);
  }

  /**
   * Whether section `id` (undefined for a new one) may nest under `parentId`:
   * the parent is the person's, and is neither the section nor one nested
   * under it.
   */
  async canNestUnder(
    userId: number,
    id: number | undefined,
    parentId: number,
  ): Promise<boolean> {
    const all = await this.listSections(userId);
    const parents = new Map(all.map((s) => [s.id, s.parent_id]));
    if (!parents.has(parentId)) {
      return false;
    }
    const reaches = (at: number | null | undefined): boolean =>
      at === null || at === undefined
        ? false
        : at === id || reaches(parents.get(at));
    return !reaches(parentId);
  }

  /** The ids of everyone who follows at least one feed. */
  async readerIds(): Promise<number[]> {
    const rows = await this.db
      .selectDistinct({ id: subscriptions.user_id })
      .from(subscriptions)
      .orderBy(asc(subscriptions.user_id));
    return rows.map((r) => r.id);
  }

  /** Put a feed forward for everyone; it waits for a curator. */
  async addRecommendation(
    userId: number,
    input: { url: string; title?: string; description: string },
  ): Promise<FeedRecommendation> {
    const [row] = await this.db
      .insert(feedRecommendations)
      .values({
        user_id: userId,
        url: input.url,
        title: input.title ?? null,
        description: input.description,
      })
      .returning();
    return row!;
  }

  /** Recommendations with this status: approved ones last decided first, others newest first. */
  async listRecommendations(
    status: 'pending' | 'approved' | 'declined',
  ): Promise<FeedRecommendation[]> {
    return this.db
      .select()
      .from(feedRecommendations)
      .where(eq(feedRecommendations.status, status))
      .orderBy(
        desc(
          sql`coalesce(${feedRecommendations.decided_at}, ${feedRecommendations.created_at})`,
        ),
        desc(feedRecommendations.id),
      );
  }

  /** Approve or decline a recommendation; undefined when there is none. */
  async decideRecommendation(
    id: number,
    status: 'approved' | 'declined',
  ): Promise<FeedRecommendation | undefined> {
    const [row] = await this.db
      .update(feedRecommendations)
      .set({ status, decided_at: sql`datetime('now')` })
      .where(eq(feedRecommendations.id, id))
      .returning();
    return row;
  }
}
