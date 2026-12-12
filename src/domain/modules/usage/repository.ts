/**
 * @packageDocumentation
 *
 * Data access for the daily AI budget: one `ai_usage` row for each question the
 * model is asked, counted by kind and by day. It reads and writes only the
 * `aiUsage` table, and the usage module is the only caller of it.
 */

import { and, eq, sql } from 'drizzle-orm';
import { aiUsage } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';
import type { UsageKind } from '@/domain/modules/usage/model';

/** Reads and writes the `ai_usage` rows that the daily budgets count. */
export class UsageRepository {
  constructor(readonly db: Database) {}

  /**
   * Note one question asked of the model. A cached answer is noted but not counted
   * against the budget, so `cached` rows are skipped by {@link usageSince}.
   *
   * @param userId - the person who asked
   * @param kind - the budget the question counts against
   * @param cached - true when a stored answer was served instead of asking the model
   */
  async recordUsage(
    userId: number,
    kind: UsageKind,
    cached = false,
  ): Promise<void> {
    const usage = this.db
      .insert(aiUsage)
      .values({ user_id: userId, kind, cached: cached ? 1 : 0 });
    await usage;
  }

  /**
   * How many questions of `kind` the person asked of the model since `since`.
   *
   * @param userId - the person
   * @param kind - the budget to count
   * @param since - the start of the window, as a stored timestamp
   * @returns the number of questions the model answered in the window
   */
  async usageSince(
    userId: number,
    kind: UsageKind,
    since: string,
  ): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(aiUsage)
      .where(
        and(
          eq(aiUsage.user_id, userId),
          eq(aiUsage.kind, kind),
          eq(aiUsage.cached, 0),
          sql`${aiUsage.created_at} >= ${since}`,
        ),
      );
    return row?.n ?? 0;
  }
}
