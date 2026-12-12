/**
 * @packageDocumentation
 *
 * The `preferences` table: one row per person, read with defaults for what
 * they never set.
 */

import { eq, sql } from 'drizzle-orm';
import { preferences } from '@/domain/db/schema';
import { DEFAULT_PREFERENCES } from '@/domain/modules/preferences/model';
import type { Database } from '@/domain/db/client';
import type { Preferences } from '@/domain/modules/preferences/model';

/** A stored JSON value, or `fallback` when it does not parse. */
function storedJson<T>(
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
function oneOf<T extends string>(
  value: string,
  allowed: readonly T[],
  fallback: T,
): T {
  return allowed.find((a) => a === value) ?? fallback;
}

const isStringList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');

const isSwitches = (v: unknown): v is Record<string, boolean> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.values(v).every((x) => typeof x === 'boolean');

/** Reads and writes the preferences table. */
export class PreferencesRepository {
  constructor(readonly db: Database) {}

  /** A person's preferences, with the defaults for what they never set. */
  async getPreferences(userId: number): Promise<Preferences> {
    const row = await this.db.query.preferences.findFirst({
      where: eq(preferences.user_id, userId),
    });
    if (!row) {
      return DEFAULT_PREFERENCES;
    }
    const d = DEFAULT_PREFERENCES;
    return {
      story_clustering: row.story_clustering === 1,
      cluster_mode: oneOf(row.cluster_mode, ['title', 'related'], 'related'),
      cluster_mark_read: row.cluster_mark_read === 1,
      cluster_preview_style: oneOf(
        row.cluster_preview_style,
        ['single_line', 'expanded'],
        'single_line',
      ),
      briefing_enabled: row.briefing_enabled === 1,
      briefing_story_count: row.briefing_story_count,
      briefing_length: oneOf(
        row.briefing_length,
        ['short', 'medium', 'detailed'],
        'medium',
      ),
      briefing_style: oneOf(
        row.briefing_style,
        ['editorial', 'bullets', 'headlines'],
        'bullets',
      ),
      briefing_read_filter: oneOf(
        row.briefing_read_filter,
        ['unread', 'focus'],
        'unread',
      ),
      briefing_frequency: oneOf(
        row.briefing_frequency,
        ['daily', 'twice_daily', 'thrice_daily', 'weekly'],
        'daily',
      ),
      briefing_time: row.briefing_time,
      briefing_day: row.briefing_day,
      timezone: row.timezone,
      briefing_sources: row.briefing_sources,
      briefing_include_read: row.briefing_include_read === 1,
      briefing_model: row.briefing_model,
      briefing_sections: storedJson(
        row.briefing_sections,
        d.briefing_sections,
        isSwitches,
      ),
      briefing_section_order: storedJson(
        row.briefing_section_order,
        d.briefing_section_order,
        isStringList,
      ),
      briefing_prompts: storedJson(
        row.briefing_prompts,
        d.briefing_prompts,
        isStringList,
      ),
      intelligence:
        row.intelligence === 'focus' || row.intelligence === 'all'
          ? row.intelligence
          : 'unread',
      mark_read_on_open: row.mark_read_on_open === 1,
      auto_mark_read_days: row.auto_mark_read_days,
      mark_read_on_scroll: row.mark_read_on_scroll === 1,
    };
  }

  /** Change some of a person's preferences; returns all of them. */
  async updatePreferences(
    userId: number,
    changes: Partial<Preferences>,
  ): Promise<Preferences> {
    const next = { ...(await this.getPreferences(userId)), ...changes };
    const row = {
      story_clustering: next.story_clustering ? 1 : 0,
      cluster_mode: next.cluster_mode,
      cluster_mark_read: next.cluster_mark_read ? 1 : 0,
      cluster_preview_style: next.cluster_preview_style,
      briefing_enabled: next.briefing_enabled ? 1 : 0,
      briefing_story_count: next.briefing_story_count,
      briefing_length: next.briefing_length,
      briefing_style: next.briefing_style,
      briefing_read_filter: next.briefing_read_filter,
      intelligence: next.intelligence,
      mark_read_on_open: next.mark_read_on_open ? 1 : 0,
      auto_mark_read_days: next.auto_mark_read_days,
      briefing_frequency: next.briefing_frequency,
      briefing_time: next.briefing_time,
      briefing_day: next.briefing_day,
      timezone: next.timezone,
      briefing_sources: next.briefing_sources,
      briefing_include_read: next.briefing_include_read ? 1 : 0,
      briefing_model: next.briefing_model,
      briefing_sections: JSON.stringify(next.briefing_sections),
      briefing_section_order:
        next.briefing_section_order === null
          ? null
          : JSON.stringify(next.briefing_section_order),
      briefing_prompts: JSON.stringify(next.briefing_prompts),
      mark_read_on_scroll: next.mark_read_on_scroll ? 1 : 0,
      updated_at: sql`(datetime('now'))`,
    };
    await this.db
      .insert(preferences)
      .values({ user_id: userId, ...row })
      .onConflictDoUpdate({ target: preferences.user_id, set: row });
    return next;
  }

  /** The ids of everyone who changed a preference, with their preferences. */
  async allPreferences(): Promise<Map<number, Preferences>> {
    const rows = await this.db
      .select({ id: preferences.user_id })
      .from(preferences);
    return new Map(
      await Promise.all(
        rows.map(async ({ id }): Promise<[number, Preferences]> => [
          id,
          await this.getPreferences(id),
        ]),
      ),
    );
  }
}
