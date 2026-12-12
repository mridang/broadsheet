/**
 * @packageDocumentation
 *
 * The editions module's data access: the queries that read and write only its own
 * tables.
 */

import { and, asc, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { briefings, issues, editionIssues, editions } from '@/domain/db/schema';

import { EditionRows } from '@/domain/modules/editions/model';
import type { Database } from '@/domain/db/client';

import type {
  CustomEdition,
  EditionChanges,
  IssueListing,
  NewBriefing,
  StoredBriefing,
  StoredEditionIssue,
  StoredIssue,
} from '@/domain/modules/editions/model';

const decode = new EditionRows();

/** Reads and writes the tables of the editions module. */
export class EditionsRepository {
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

  /** Store a briefing, replacing the one for the same slot and day. */
  async saveBriefing(b: NewBriefing): Promise<StoredBriefing> {
    const { user_id, slot, local_date, ...rest } = b;
    const [row] = await this.db
      .insert(briefings)
      .values(b)
      .onConflictDoUpdate({
        target: [briefings.user_id, briefings.slot, briefings.local_date],
        set: { ...rest, created_at: sql`(datetime('now'))` },
      })
      .returning();
    if (!row) {
      throw new Error(`briefing ${user_id}/${slot}/${local_date}`);
    }
    return row;
  }

  /** A person's briefing for a slot and day, if one was written. */
  async findBriefing(
    userId: number,
    slot: string,
    localDate: string,
  ): Promise<StoredBriefing | undefined> {
    return this.db.query.briefings.findFirst({
      where: and(
        eq(briefings.user_id, userId),
        eq(briefings.slot, slot),
        eq(briefings.local_date, localDate),
      ),
    });
  }

  /** One of a person's briefings by id. */
  async getBriefing(
    userId: number,
    id: number,
  ): Promise<StoredBriefing | undefined> {
    return this.db.query.briefings.findFirst({
      where: and(eq(briefings.user_id, userId), eq(briefings.id, id)),
    });
  }

  /**
   * Briefings newest first, at most `limit`, each with a smaller id than
   * `before` when given: one person's (`userId`), or everyone's.
   */
  async listBriefings(
    userId: number | undefined,
    limit: number,
    before?: number,
  ): Promise<StoredBriefing[]> {
    const where = [
      ...(userId === undefined ? [] : [eq(briefings.user_id, userId)]),
      ...(before === undefined ? [] : [lt(briefings.id, before)]),
    ];
    return this.db
      .select()
      .from(briefings)
      .where(where.length > 0 ? and(...where) : undefined)
      .orderBy(desc(briefings.id))
      .limit(limit);
  }

  /**
   * The stories the person's briefings since `since` covered, leaving out
   * the one for `except` (a slot and local date) that is being written again.
   */
  async briefedSince(
    userId: number,
    since: string,
    except?: { readonly slot: string; readonly date: string },
  ): Promise<string[]> {
    const rows = await this.db
      .select({
        stories: briefings.stories,
        slot: briefings.slot,
        date: briefings.local_date,
      })
      .from(briefings)
      .where(
        and(eq(briefings.user_id, userId), gte(briefings.created_at, since)),
      );
    return rows
      .filter((r) => !(except?.slot === r.slot && except.date === r.date))
      .map((r) => r.stories);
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
