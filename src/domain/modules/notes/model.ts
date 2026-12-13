/**
 * @packageDocumentation
 *
 * What a briefing is: the note a person is sent for a slot (morning, midday and so
 * on) on a local day, with the stories it covers. The table is owned by this module,
 * so the row shapes live here and callers import them from the barrel.
 */

import type { briefings } from '@/domain/db/schema';

/** A briefing as it is stored, with its id and the time it was written. */
export type StoredBriefing = typeof briefings.$inferSelect;

/** A briefing about to be stored: everything but the id and the write time, which the table sets. */
export type NewBriefing = Omit<
  typeof briefings.$inferInsert,
  'id' | 'created_at'
>;
