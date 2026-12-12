/**
 * @packageDocumentation
 *
 * The plain facts of a briefing schedule: the fixed slots of a reader's day,
 * how early and how late a slot still counts as due, how far back each
 * frequency reads, and the shapes the schedule and the writers pass around.
 * Nothing here reads a database or the clock.
 */

import type {
  Article,
  Preferences,
  StoredBriefing,
} from '@/domain/shared/shapes';

/** The fixed slots of a reader's day, as minutes after midnight. */
export const SLOTS = {
  morning: 8 * 60 + 30,
  afternoon: 12 * 60 + 30,
  evening: 17 * 60,
} as const;

/** One of the fixed slots of the day. */
export type FixedSlot = keyof typeof SLOTS;

/** A slot: one of the fixed ones, or `custom` at the reader's own time. */
export type Slot = FixedSlot | 'custom';

/** How long before its slot a briefing is written, and how long after it may be. */
export const LEAD_MINUTES = 5;
export const GRACE_MINUTES = 55;

/** How far back a briefing reads, in hours, by how often it comes. */
export const LOOKBACK_HOURS: Record<Preferences['briefing_frequency'], number> =
  {
    daily: 24,
    twice_daily: 12,
    thrice_daily: 8,
    weekly: 7 * 24,
  };

/** A moment as the reader's clock and calendar show it. */
export interface LocalTime {
  /** YYYY-MM-DD. */
  readonly date: string;
  /** Minutes after local midnight. */
  readonly minutes: number;
  /** `sun` to `sat`. */
  readonly weekday: string;
}

/** A slot and the minute of the day it is delivered. */
export interface PreferredSlot {
  readonly slot: Slot;
  readonly at: number;
}

/** A story to decorate, with what its cluster says about it. */
export interface Entry {
  readonly article: Article;
  readonly also?: readonly string[];
  readonly coverage?: number;
}

/** What writing a briefing did. */
export interface Written {
  readonly briefing?: StoredBriefing;
  /** Whether it replaced one already stored for the slot and day. */
  readonly replaced: boolean;
  /** Why none was written, when none was. */
  readonly skipped?: string;
}
