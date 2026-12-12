/**
 * @packageDocumentation
 *
 * The `rivers` table: pinning a river to a place in a column, replacing the whole
 * set, moving the rivers after a removed one up, and listing a person's rivers in
 * column order. It reads and writes that table only.
 */

import { and, asc, eq } from 'drizzle-orm';
import { rivers } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';
import type { River, RiverInput } from '@/domain/modules/rivers/model';

/** A stored row as a {@link River}, with an unknown column read as the left one. */
function riverOf(row: typeof rivers.$inferSelect): River {
  return { ...row, side: row.side === 'right' ? 'right' : 'left' };
}

/** Reads and writes the rivers the people who use the paper pin. */
export class RiversRepository {
  constructor(readonly db: Database) {}

  /** The person's rivers: the left column, then the right, each in order. */
  async list(userId: number): Promise<River[]> {
    const rows = await this.db
      .select()
      .from(rivers)
      .where(eq(rivers.user_id, userId))
      .orderBy(asc(rivers.side), asc(rivers.position));
    return rows.map((row) => riverOf(row));
  }

  /**
   * Pin a river at a place, or change what the river already there lists.
   * `created` says whether the place was empty.
   */
  async place(
    userId: number,
    input: RiverInput,
  ): Promise<{ readonly river: River; readonly created: boolean }> {
    const at = and(
      eq(rivers.user_id, userId),
      eq(rivers.side, input.side),
      eq(rivers.position, input.position),
    );
    const [moved] = await this.db
      .update(rivers)
      .set({ river_id: input.river_id })
      .where(at)
      .returning();
    if (moved) {
      return { river: riverOf(moved), created: false };
    }
    const [row] = await this.db
      .insert(rivers)
      .values({ user_id: userId, ...input })
      .returning();
    return { river: riverOf(row!), created: true };
  }

  /** Replace all of the person's rivers with these, in one go. */
  async replace(userId: number, list: readonly RiverInput[]): Promise<River[]> {
    await this.db.batch([
      this.db.delete(rivers).where(eq(rivers.user_id, userId)),
      ...list.map((input) =>
        this.db.insert(rivers).values({ user_id: userId, ...input }),
      ),
    ]);
    return this.list(userId);
  }

  /**
   * Remove one of the person's rivers and close the gap it leaves in its
   * column. True when they had it.
   */
  async remove(userId: number, id: number): Promise<boolean> {
    const [gone] = await this.db
      .delete(rivers)
      .where(and(eq(rivers.id, id), eq(rivers.user_id, userId)))
      .returning();
    if (!gone) {
      return false;
    }
    const all = await this.list(userId);
    const rest = all.filter((r) => r.side === gone.side);
    await rest.reduce<Promise<void>>(async (previous, river, position) => {
      await previous;
      if (river.position !== position) {
        await this.db
          .update(rivers)
          .set({ position })
          .where(eq(rivers.id, river.id));
      }
    }, Promise.resolve());
    return true;
  }
}
