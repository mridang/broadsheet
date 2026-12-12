/**
 * @packageDocumentation
 *
 * What an edition is: a person's paper for one day, the briefing a slot writes,
 * and the custom editions a person keeps beside their default one with its own
 * rules. It also holds the calendar arithmetic that names an issue by its date.
 * The module owns these shapes, so callers import them from the barrel.
 */

import { idsOf } from '@/domain/shared/json';
import type {
  briefings,
  issues,
  editionIssues,
  editions,
} from '@/domain/db/schema';

/** A briefing as it is stored, with its id and the time it was written. */
export type StoredBriefing = typeof briefings.$inferSelect;

/** A briefing about to be stored: everything but the id and the write time, which the table sets. */
export type NewBriefing = Omit<
  typeof briefings.$inferInsert,
  'id' | 'created_at'
>;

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

/** A custom edition's stored paper for one day. `layout` is the JSON the paper is drawn from. */
export type StoredEditionIssue = typeof editionIssues.$inferSelect;

/**
 * A named paper a person keeps beside their default one, with the rules that pick
 * its stories: the sections it prints (none for every feed), a search its stories
 * must match and a tag they must be saved under.
 */
export interface CustomEdition {
  /** The row id of the edition. */
  readonly id: number;
  /** The person the edition belongs to. */
  readonly user_id: number;
  /** The name the person gave it. */
  readonly name: string;
  /** The sections it prints, with an empty list meaning every feed. */
  readonly section_ids: readonly number[];
  /** A search its stories must match, or none. */
  readonly query: string | null;
  /** A tag its stories must be saved under, or none. */
  readonly tag: string | null;
  /** When the edition was made. */
  readonly created_at: string | null;
}

/**
 * What adding or changing a custom edition may set. Each field is optional, so an
 * update sends only what changed.
 */
export interface EditionChanges {
  /** The new name. */
  readonly name?: string;
  /** The new sections, replacing the old ones. */
  readonly section_ids?: readonly number[];
  /** The new search, or null to clear it. */
  readonly query?: string | null;
  /** The new tag, or null to clear it. */
  readonly tag?: string | null;
}

const ISSUE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * Calendar arithmetic on the YYYY-MM-DD dates that name an issue. It works in UTC
 * so a day is always 24 hours long, and it keeps no state.
 */
export class IssueDates {
  /**
   * The day `days` days before a YYYY-MM-DD date.
   *
   * @param date - the date to step back from, as YYYY-MM-DD
   * @param days - how many days to step back
   * @returns the earlier date, as YYYY-MM-DD
   */
  daysBefore(date: string, days: number): string {
    return new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }

  /**
   * The day before a YYYY-MM-DD date.
   *
   * @param date - the date to step back from, as YYYY-MM-DD
   * @returns the previous date, as YYYY-MM-DD
   */
  dayBefore(date: string): string {
    return this.daysBefore(date, 1);
  }

  /**
   * Whether a string is a real calendar date written YYYY-MM-DD. A shape match is
   * not enough: 2026-02-30 is rejected because it does not round-trip.
   *
   * @param date - the text to check
   * @returns true when it names a day that exists
   */
  isIssueDate(date: string): boolean {
    if (!ISSUE_DATE_PATTERN.test(date)) {
      return false;
    }
    const ms = Date.parse(`${date}T00:00:00Z`);
    return !Number.isNaN(ms) && new Date(ms).toISOString().startsWith(date);
  }
}

/**
 * Decodes stored custom editions into the shape callers use. The section list is
 * stored as JSON text, and this turns it back into an array. It keeps no state.
 */
export class EditionRows {
  /**
   * A stored custom edition with its section list decoded.
   *
   * @param row - the edition as the table stores it
   * @returns the edition with `section_ids` as an array of numbers
   */
  of(row: typeof editions.$inferSelect): CustomEdition {
    return { ...row, section_ids: idsOf(row.section_ids) };
  }
}
