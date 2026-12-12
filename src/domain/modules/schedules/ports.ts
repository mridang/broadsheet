/**
 * @packageDocumentation
 *
 * What the schedules module needs from outside itself. A schedule is computed
 * from a reader's preferences and a moment in time, so it needs only the
 * schedule fields of the preferences, which are declared here. Two text rules
 * decorate a briefing's entries (a source's host name and a date's edition
 * title); they come from the render layer through a port, so this module never
 * imports it.
 */

import type { BriefingFrequency } from '@/domain/modules/schedules/model';

/** The parts of a reader's preferences that decide when their briefing is due. */
export interface SchedulePreferences {
  /** Whether briefings are on at all. */
  readonly briefing_enabled: boolean;
  /** How often a briefing comes. */
  readonly briefing_frequency: BriefingFrequency;
  /** `auto`, `morning`, `afternoon`, `evening`, or a time written HH:MM. */
  readonly briefing_time: string;
  /** The weekday a weekly briefing comes: `sun` to `sat`. */
  readonly briefing_day: string;
  /** The reader's IANA time zone, such as `Europe/Helsinki`. */
  readonly timezone: string;
}

/** The text rules a briefing's title and entries use. */
export interface ScheduleFormatting {
  /** The host name of an address, without a leading `www.`. */
  hostOf(url: string): string;
  /** A YYYY-MM-DD edition date as a long, readable date such as "Saturday, June 21, 2026". */
  formatEdition(date: string): string;
}

/** What the schedules module asks of the rest of the app. */
export interface SchedulesPorts {
  /** The text rules a briefing's title and entries use. */
  readonly format: ScheduleFormatting;
}
