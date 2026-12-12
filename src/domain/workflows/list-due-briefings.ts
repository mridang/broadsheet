/**
 * @packageDocumentation
 *
 * The briefings that have come due and are not written yet: for every reader,
 * each slot of their day whose time has come on their own clock, by their
 * preferences (the defaults for those who changed none), skipping a slot that
 * already has a briefing. The workflow only joins the answers of the
 * subscriptions, preferences, schedules and editions modules, so the rules of
 * a schedule stay in the schedules module.
 */

import { DEFAULT_PREFERENCES } from '@/domain/modules/preferences';
import type { EditionsService } from '@/domain/modules/editions';
import type { PreferencesService } from '@/domain/modules/preferences';
import type { SchedulesService, Slot } from '@/domain/modules/schedules';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';

/** One briefing that is due: whose, which slot, and the reader's local date. */
export interface DueBriefing {
  readonly user: number;
  readonly slot: Slot;
  readonly date: string;
}

/** Lists the briefings that are due at a moment and not yet written. */
export class ListDueBriefings {
  /**
   * @param subscriptions - the readers, who are the people following something
   * @param preferences - each reader's briefing schedule
   * @param schedules - the slots that are due for a schedule at a moment
   * @param editions - the briefings already written, which are skipped
   */
  constructor(
    readonly subscriptions: SubscriptionsService,
    readonly preferences: PreferencesService,
    readonly schedules: SchedulesService,
    readonly editions: EditionsService,
  ) {}

  /**
   * The briefings due at `at` that are not written yet, in reader order and
   * then slot order. A slot is due from its lead time up to its grace period,
   * measured on the reader's own clock.
   *
   * @param at - the moment being checked
   * @returns the briefings to write
   */
  async run(at: Date): Promise<DueBriefing[]> {
    const [readers, prefs] = await Promise.all([
      this.subscriptions.readerIds(),
      this.preferences.all(),
    ]);
    const candidates = readers.flatMap((user) =>
      this.schedules
        .dueSlots(prefs.get(user) ?? DEFAULT_PREFERENCES, at)
        .map(({ slot, date }): DueBriefing => ({ user, slot, date })),
    );
    return candidates.reduce<Promise<DueBriefing[]>>(
      async (previous, candidate) => {
        const due = await previous;
        return (await this.editions.findBriefing(
          candidate.user,
          candidate.slot,
          candidate.date,
        ))
          ? due
          : [...due, candidate];
      },
      Promise.resolve([]),
    );
  }
}
