/**
 * @packageDocumentation
 *
 * What a stored issue is: the paper a person's day was laid out as, and the short
 * listing the issue archive shows for each day. The table is owned by this module,
 * so the row shapes live here and callers import them from the barrel.
 */

import type { issues } from '@/domain/db/schema';

/** One day in a person's list of stored issues. */
export interface IssueListing {
  /** The day the issue is for, as YYYY-MM-DD. */
  readonly date: string;
  /** The briefing the issue printed, or none when the day had none. */
  readonly briefing: string | null;
  /** When the issue was laid out. */
  readonly created_at: string | null;
}

/** A person's stored paper for one day. `layout` is the JSON the paper is drawn from. */
export type StoredIssue = typeof issues.$inferSelect;
