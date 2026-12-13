/**
 * @packageDocumentation
 *
 * The recommendations module's data access: feeds put forward for everyone and their curation. Reads and writes only the `feed_recommendations` table.
 */

import { desc, eq, sql } from 'drizzle-orm';
import { feedRecommendations } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';
import type { FeedRecommendation } from '@/domain/modules/recommendations/model';

/** Reads and writes the `feed_recommendations` table, which this module owns. */
export class RecommendationsRepository {
  constructor(readonly db: Database) {}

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
