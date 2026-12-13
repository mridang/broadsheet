/**
 * @packageDocumentation
 *
 * The notes module's data access: the briefings a person was sent for a slot on a
 * local day. A briefing is written once per slot and day, so a second write for
 * the same key replaces the first. Reads and writes only the `briefings` table.
 */

import { and, desc, eq, gte, lt, sql } from 'drizzle-orm';
import { briefings } from '@/domain/db/schema';

import type { Database } from '@/domain/db/client';
import type { NewBriefing, StoredBriefing } from '@/domain/modules/notes/model';

/** Reads and writes the `briefings` table, which the notes module owns. */
export class NotesRepository {
  constructor(readonly db: Database) {}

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
}
