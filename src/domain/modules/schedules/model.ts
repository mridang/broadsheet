/**
 * @packageDocumentation
 *
 * The plain facts of a briefing schedule: the fixed slots of a reader's day,
 * how early and how late a slot still counts as due, how far back each
 * frequency reads, and the shapes the schedule and the writers pass around.
 * The frequency names and the article fields are copies of what the preferences
 * and articles modules own; a test keeps the frequency copy equal to its
 * original. Nothing here reads a database or the clock.
 */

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

/** How long before its slot a briefing is written, in minutes. */
export const LEAD_MINUTES = 10;
/** How long after its slot a briefing may still be written, in minutes. */
export const GRACE_MINUTES = 55;

/** How often a reader's briefing comes. A copy of the preferences module's frequencies. */
export type BriefingFrequency =
  'daily' | 'twice_daily' | 'thrice_daily' | 'weekly';

/** How far back a briefing reads, in hours, by how often it comes. */
export const LOOKBACK_HOURS: Record<BriefingFrequency, number> = {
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

/**
 * A stored article row, as an entry carries it. The schedule reads only the
 * identity, source, URL and cluster fields, but an entry is handed on to the
 * briefing and the issue as the full row, so this copies every column with the
 * same types. The articles module owns the table.
 */
export interface StoryArticle {
  readonly id: number;
  readonly source_id: number;
  readonly url: string;
  readonly title: string | null;
  readonly source: string | null;
  readonly image: string | null;
  readonly favicon: string | null;
  readonly summary: string | null;
  readonly published_at: string | null;
  readonly points: number | null;
  readonly body_text: string | null;
  readonly comments_url: string | null;
  readonly guid: string | null;
  readonly original_summary: string | null;
  readonly author: string | null;
  readonly tags: string;
  readonly edition: string | null;
  readonly cluster_id: number | null;
  readonly fetched_at: string | null;
}

/** A story to decorate, with what its cluster says about it. */
export interface Entry {
  readonly article: StoryArticle;
  readonly also?: readonly string[];
  readonly coverage?: number;
}

/**
 * A stored briefing row, as a write reports it back. A copy of every column of
 * the briefings table with the same types; the editions module owns the table.
 */
export interface WrittenBriefing {
  readonly id: number;
  readonly user_id: number;
  readonly slot: string;
  readonly local_date: string;
  readonly frequency: string;
  readonly period_start: string;
  readonly title: string;
  readonly summary: string | null;
  readonly stories: string;
  readonly sections: string;
  readonly status: string;
  readonly error: string | null;
  readonly model: string | null;
  readonly tokens: number | null;
  readonly seconds: number | null;
  readonly created_at: string | null;
}

/** What writing a briefing did. */
export interface Written {
  readonly briefing?: WrittenBriefing;
  /** Whether it replaced one already stored for the slot and day. */
  readonly replaced: boolean;
  /** Why none was written, when none was. */
  readonly skipped?: string;
}
