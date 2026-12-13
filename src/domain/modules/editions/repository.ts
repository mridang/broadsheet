/**
 * @packageDocumentation
 *
 * The editions module's data access: the queries that read and write only its own
 * tables.
 */

import { and, asc, eq, sql } from 'drizzle-orm';
import { editionIssues, editions } from '@/domain/db/schema';

import { EditionRows } from '@/domain/modules/editions/model';
import type { Database } from '@/domain/db/client';

import type {
  CustomEdition,
  EditionChanges,
  StoredEditionIssue,
} from '@/domain/modules/editions/model';

const decode = new EditionRows();

/** Reads and writes the tables of the editions module. */
export class EditionsRepository {
  constructor(readonly db: Database) {}

  /** The person's custom editions, oldest first. */
  async listCustomEditions(userId: number): Promise<CustomEdition[]> {
    const rows = await this.db
      .select()
      .from(editions)
      .where(eq(editions.user_id, userId))
      .orderBy(asc(editions.id));
    return rows.map((row) => decode.of(row));
  }
  /** Every custom edition, for the daily run to lay out. */
  async allCustomEditions(): Promise<CustomEdition[]> {
    const rows = await this.db
      .select()
      .from(editions)
      .orderBy(asc(editions.id));
    return rows.map((row) => decode.of(row));
  }
  /** The person's custom edition with this id, or undefined if not theirs. */
  async getCustomEdition(
    userId: number,
    id: number,
  ): Promise<CustomEdition | undefined> {
    const row = await this.db.query.editions.findFirst({
      where: and(eq(editions.id, id), eq(editions.user_id, userId)),
    });
    return row ? decode.of(row) : undefined;
  }
  /** Add a custom edition. */
  async addCustomEdition(
    userId: number,
    changes: EditionChanges & { readonly name: string },
  ): Promise<CustomEdition> {
    const rows = await this.db
      .insert(editions)
      .values({
        user_id: userId,
        name: changes.name,
        section_ids: JSON.stringify(changes.section_ids ?? []),
        query: changes.query ?? null,
        tag: changes.tag ?? null,
      })
      .returning();
    return decode.of(rows[0]!);
  }
  /** Change a custom edition. Undefined when it is not the person's. */
  async updateCustomEdition(
    userId: number,
    id: number,
    { section_ids, ...rest }: EditionChanges,
  ): Promise<CustomEdition | undefined> {
    const set = {
      ...rest,
      ...(section_ids ? { section_ids: JSON.stringify(section_ids) } : {}),
    };
    if (Object.keys(set).length > 0) {
      await this.db
        .update(editions)
        .set(set)
        .where(and(eq(editions.id, id), eq(editions.user_id, userId)));
    }
    return this.getCustomEdition(userId, id);
  }
  /**
   * Remove a custom edition and the issues it printed. True when there was
   * one to remove.
   */
  async removeCustomEdition(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(editions)
      .where(and(eq(editions.id, id), eq(editions.user_id, userId)))
      .returning({ id: editions.id });
    if (removed.length === 0) {
      return false;
    }
    await this.db.delete(editionIssues).where(eq(editionIssues.edition_id, id));
    return true;
  }
  /** Store (or replace) a custom edition's paper for one day. */
  async saveEditionIssue(
    editionId: number,
    date: string,
    layout: string,
    briefing: string | null,
    briefingStories: string | null = null,
  ): Promise<void> {
    await this.db
      .insert(editionIssues)
      .values({
        edition_id: editionId,
        date,
        layout,
        briefing,
        briefing_stories: briefingStories,
      })
      .onConflictDoUpdate({
        target: [editionIssues.edition_id, editionIssues.date],
        set: {
          layout,
          briefing,
          briefing_stories: briefingStories,
          created_at: sql`(datetime('now'))`,
        },
      });
  }
  /** A custom edition's stored paper for one day, if one was laid out. */
  async getEditionIssue(
    editionId: number,
    date: string,
  ): Promise<StoredEditionIssue | undefined> {
    return this.db.query.editionIssues.findFirst({
      where: and(
        eq(editionIssues.edition_id, editionId),
        eq(editionIssues.date, date),
      ),
    });
  }
}
