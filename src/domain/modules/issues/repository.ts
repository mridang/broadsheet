/**
 * @packageDocumentation
 *
 * The issues module's data access: the papers stored for a person's day. Reads and
 * writes only the `issues` table; a custom edition's paper is stored elsewhere, in
 * the editions module's `edition_issues` table.
 */

import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { issues } from '@/domain/db/schema';

import type { Database } from '@/domain/db/client';
import type { IssueListing, StoredIssue } from '@/domain/modules/issues/model';

/** Reads and writes the `issues` table, which the issues module owns. */
export class IssuesRepository {
  constructor(readonly db: Database) {}

  /** Store (or replace) a person's paper for one day. */
  async saveIssue(
    userId: number,
    date: string,
    layout: string,
    briefing: string | null,
    briefingStories: string | null = null,
  ): Promise<void> {
    await this.db
      .insert(issues)
      .values({
        user_id: userId,
        date,
        layout,
        briefing,
        briefing_stories: briefingStories,
      })
      .onConflictDoUpdate({
        target: [issues.user_id, issues.date],
        set: {
          layout,
          briefing,
          briefing_stories: briefingStories,
          created_at: sql`(datetime('now'))`,
        },
      });
  }
  /** A person's stored paper for one day, if one was laid out. */
  async getIssue(
    userId: number,
    date: string,
  ): Promise<StoredIssue | undefined> {
    return this.db.query.issues.findFirst({
      where: and(eq(issues.user_id, userId), eq(issues.date, date)),
    });
  }
  /**
   * A person's stored issues, newest first: at most `limit`, each before the
   * date `before` when given.
   */
  async listIssues(
    userId: number,
    limit: number,
    before?: string,
  ): Promise<IssueListing[]> {
    return this.db
      .select({
        date: issues.date,
        briefing: issues.briefing,
        created_at: issues.created_at,
      })
      .from(issues)
      .where(
        before === undefined
          ? eq(issues.user_id, userId)
          : and(eq(issues.user_id, userId), lt(issues.date, before)),
      )
      .orderBy(desc(issues.date))
      .limit(limit);
  }
}
