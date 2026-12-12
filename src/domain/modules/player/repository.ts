/**
 * @packageDocumentation
 *
 * The `players` table: reading a person's player, replacing it and clearing
 * it. It reads and writes that table only, and a stored queue or history that
 * is not a clean list of ids is read as empty rather than failing.
 */

import { eq, sql } from 'drizzle-orm';
import { players } from '@/domain/db/schema';
import { EMPTY_PLAYER } from '@/domain/modules/player/model';
import type { Database } from '@/domain/db/client';
import type { PlayerState } from '@/domain/modules/player/model';

/** A stored JSON array of ids, keeping only the whole numbers in it. */
function idsOf(stored: string): number[] {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is number => Number.isInteger(v) && v > 0)
      : [];
  } catch {
    return [];
  }
}

/** Reads and writes each person's player. */
export class PlayerRepository {
  constructor(readonly db: Database) {}

  /** The person's player, or the empty one when they never listened. */
  async get(userId: number): Promise<PlayerState> {
    const [row] = await this.db
      .select()
      .from(players)
      .where(eq(players.user_id, userId))
      .limit(1);
    if (!row) {
      return EMPTY_PLAYER;
    }
    return {
      rate: row.rate,
      current:
        row.current_article_id === null
          ? null
          : { article_id: row.current_article_id, position: row.position },
      queue: idsOf(row.queue),
      history: idsOf(row.history),
    };
  }

  /** Replace the person's player, creating it on the first save. */
  async put(userId: number, state: PlayerState): Promise<void> {
    const row = {
      rate: state.rate,
      current_article_id: state.current?.article_id ?? null,
      position: state.current?.position ?? 0,
      queue: JSON.stringify(state.queue),
      history: JSON.stringify(state.history),
      updated_at: sql`(datetime('now'))`,
    };
    await this.db
      .insert(players)
      .values({ user_id: userId, ...row })
      .onConflictDoUpdate({ target: players.user_id, set: row });
  }

  /** Forget the person's player. True when there was one. */
  async clear(userId: number): Promise<boolean> {
    const removed = await this.db
      .delete(players)
      .where(eq(players.user_id, userId))
      .returning({ id: players.user_id });
    return removed.length > 0;
  }
}
