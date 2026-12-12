/**
 * @packageDocumentation
 *
 * The `feed_imports` table: starting an import, recording what each chunk
 * did, marking it finished, reading one back for its owner and deleting the
 * finished ones that are old. It reads and writes that table only.
 */

import { and, eq, isNotNull, lt, sql } from 'drizzle-orm';

import { feedImports } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';
import type {
  ImportRun,
  ImportStatus,
  ImportSummary,
} from '@/domain/modules/imports/model';

/** A stored `rejected` list, or none. */
function rejectedOf(stored: string): ImportRun['rejected'] {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) ? (parsed as ImportRun['rejected']) : [];
  } catch {
    return [];
  }
}

/** Reads and writes the imports of the people who use the paper. */
export class ImportsRepository {
  constructor(readonly db: Database) {}

  /** Record a new import of `total` entries for `uid`, returning it as running. */
  async start(uid: number, total: number): Promise<ImportRun> {
    const id = crypto.randomUUID();
    const insert = this.db.insert(feedImports).values({
      id,
      user_id: uid,
      total,
    });
    await insert;
    return {
      id,
      status: 'running',
      total,
      processed: 0,
      added: 0,
      skipped: 0,
      sections_added: 0,
      rejected: [],
    };
  }

  /** One of `uid`'s imports, or none. */
  async get(uid: number, id: string): Promise<ImportRun | undefined> {
    const [row] = await this.db
      .select()
      .from(feedImports)
      .where(and(eq(feedImports.id, id), eq(feedImports.user_id, uid)))
      .limit(1);
    return row
      ? {
          id: row.id,
          status: row.status,
          total: row.total,
          processed: row.processed,
          added: row.added,
          skipped: row.skipped,
          sections_added: row.sections_added,
          rejected: rejectedOf(row.rejected),
        }
      : undefined;
  }

  /**
   * Add what a chunk did to the import: the entries it looked at, the counts,
   * and its rejected entries appended to those already kept.
   */
  async addChunk(
    id: string,
    processed: number,
    summary: ImportSummary,
  ): Promise<void> {
    const [row] = await this.db
      .select({ rejected: feedImports.rejected })
      .from(feedImports)
      .where(eq(feedImports.id, id))
      .limit(1);
    await this.db
      .update(feedImports)
      .set({
        processed: sql`${feedImports.processed} + ${processed}`,
        added: sql`${feedImports.added} + ${summary.added}`,
        skipped: sql`${feedImports.skipped} + ${summary.skipped}`,
        sections_added: sql`${feedImports.sections_added} + ${summary.sections_added}`,
        rejected: JSON.stringify([
          ...rejectedOf(row?.rejected ?? '[]'),
          ...summary.rejected,
        ]),
      })
      .where(eq(feedImports.id, id));
  }

  /** Mark an import done, or failed, and stamp when it finished. */
  async finish(id: string, status: Exclude<ImportStatus, 'running'>) {
    await this.db
      .update(feedImports)
      .set({ status, finished_at: sql`(datetime('now'))` })
      .where(eq(feedImports.id, id));
  }

  /** Delete the imports that finished before `before`, returning how many. */
  async purgeFinished(before: Date): Promise<number> {
    const stamp = before.toISOString().slice(0, 19).replace('T', ' ');
    const gone = await this.db
      .delete(feedImports)
      .where(
        and(
          isNotNull(feedImports.finished_at),
          lt(feedImports.finished_at, stamp),
        ),
      )
      .returning({ id: feedImports.id });
    return gone.length;
  }
}
