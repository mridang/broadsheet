/**
 * @packageDocumentation
 *
 * What a person chose about clustering, reading and the editor's note, and
 * what someone who has changed nothing gets.
 */

/** How much of the paper training lets through. */
export type Intelligence = 'focus' | 'unread' | 'all';

export type BriefingFrequency =
  'daily' | 'twice_daily' | 'thrice_daily' | 'weekly';

/** What a person chose about clustering and the editor's note. */
export interface Preferences {
  readonly story_clustering: boolean;
  readonly cluster_mode: 'title' | 'related';
  readonly cluster_mark_read: boolean;
  readonly cluster_preview_style: 'single_line' | 'expanded';
  readonly briefing_enabled: boolean;
  readonly briefing_story_count: number;
  readonly briefing_length: 'short' | 'medium' | 'detailed';
  readonly briefing_style: 'editorial' | 'bullets' | 'headlines';
  readonly briefing_read_filter: 'unread' | 'focus';
  /** How much of the paper training lets through (NewsBlur's intelligence). */
  readonly intelligence: Intelligence;
  /** Whether opening a story marks it read. */
  readonly mark_read_on_open: boolean;
  /** Days after which stories count as read when no feed or section says; 0 never. */
  readonly auto_mark_read_days: number;
  readonly briefing_frequency: BriefingFrequency;
  /** `auto`, `morning`, `afternoon`, `evening`, or a time written HH:MM. */
  readonly briefing_time: string;
  /** The weekday a weekly briefing comes: `sun` to `sat`. */
  readonly briefing_day: string;
  /** The person's IANA time zone, such as `Europe/Helsinki`. */
  readonly timezone: string;
  /** `all`, or `section:{id}` for one section and those nested in it. */
  readonly briefing_sources: string;
  readonly briefing_include_read: boolean;
  /** The Workers AI model, or null for the server's default. */
  readonly briefing_model: string | null;
  /** Each section the person turned on or off; absent ones are on. */
  readonly briefing_sections: Readonly<Record<string, boolean>>;
  /** The order the person put the sections in; null for the default. */
  readonly briefing_section_order: readonly string[] | null;
  /** Keyword prompts for sections of the person's own, at most five. */
  readonly briefing_prompts: readonly string[];
  /** Whether stories scrolled past are marked read. */
  readonly mark_read_on_scroll: boolean;
}
/** The preferences of someone who has changed nothing. */
export const DEFAULT_PREFERENCES: Preferences = {
  story_clustering: true,
  cluster_mode: 'related',
  cluster_mark_read: false,
  cluster_preview_style: 'single_line',
  briefing_enabled: true,
  briefing_story_count: 5,
  briefing_length: 'medium',
  briefing_style: 'bullets',
  briefing_read_filter: 'unread',
  intelligence: 'unread',
  mark_read_on_open: true,
  auto_mark_read_days: 0,
  briefing_frequency: 'daily',
  briefing_time: 'morning',
  briefing_day: 'sun',
  timezone: 'UTC',
  briefing_sources: 'all',
  briefing_include_read: false,
  briefing_model: null,
  briefing_sections: {},
  briefing_section_order: null,
  briefing_prompts: [],
  mark_read_on_scroll: false,
};

/** A stored JSON value, or `fallback` when it does not parse. */
export function storedJson<T>(
  stored: string | null,
  fallback: T,
  valid: (v: unknown) => v is T,
): T {
  if (!stored) {
    return fallback;
  }
  try {
    const parsed: unknown = JSON.parse(stored);
    return valid(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

/** `value` when it is one of `allowed`, else `fallback`. */
export function oneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.find((a) => a === value) ?? fallback;
}

export const isStringList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');

export const isSwitches = (v: unknown): v is Record<string, boolean> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((x) => typeof x === 'boolean');
