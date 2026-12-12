/**
 * @packageDocumentation
 *
 * The sections a briefing is laid out in: which ones a reader has switched on,
 * the order they print in, how the story budget is shared among them, and the
 * stored list of stories a briefing keeps under each. The paper decides nothing
 * here about a story itself; that is the briefing module's job.
 */

import { isObject } from '@/domain/shared/json';
import { isMember } from '@/domain/shared/members';
import {
  CATEGORIES,
  CUSTOM_SECTIONS,
  DEFAULT_PREFERENCES,
  DEFAULT_SECTION_ORDER,
} from '@/domain/modules/sections/model';
import type {
  BriefedStory,
  Category,
  CustomSection,
} from '@/domain/modules/sections/model';
import type {
  FiledStory,
  SectionPreferences,
} from '@/domain/modules/sections/ports';

/** The sections of a briefing: which are on, their print order, and the story budget they share. */
export class SectionsService {
  /** The custom section for the reader's `n`th prompt, counted from 0. */
  customSection(n: number): CustomSection {
    return CUSTOM_SECTIONS[n] ?? 'custom_5';
  }

  /**
   * Whether a section is on: top stories always; a keyword section only when
   * the reader wrote its prompt; any other unless the reader turned it off.
   */
  sectionOn(
    key: Category,
    prefs: Pick<SectionPreferences, 'briefing_sections' | 'briefing_prompts'>,
  ): boolean {
    if (key === 'top_stories') {
      return true;
    }
    if (
      isMember(CUSTOM_SECTIONS, key) &&
      !prefs.briefing_prompts[CUSTOM_SECTIONS.indexOf(key)]?.trim()
    ) {
      return false;
    }
    return prefs.briefing_sections[key] !== false;
  }

  /** Every section in the reader's order, then any they left out. */
  sectionOrder(
    prefs: Pick<SectionPreferences, 'briefing_section_order'>,
  ): Category[] {
    const chosen = (prefs.briefing_section_order ?? []).filter(
      (k): k is Category => isMember(CATEGORIES, k),
    );
    return [...new Set(chosen).union(new Set(DEFAULT_SECTION_ORDER))];
  }

  /**
   * Share `budget` stories among `sections` in order: weights n, n-1, … 1,
   * each section at least one, the last taking what is left.
   */
  allocate(
    budget: number,
    sections: readonly Category[],
  ): Map<Category, number> {
    const n = sections.length;
    const total = (n * (n + 1)) / 2;
    const { shares } = sections.reduce<{
      left: number;
      shares: [Category, number][];
    }>(
      (acc, key, index) => {
        const share =
          index === n - 1
            ? Math.max(acc.left, 0)
            : Math.max(1, Math.floor((budget * (n - index)) / total));
        const given = Math.min(share, Math.max(acc.left, 0));
        return {
          left: acc.left - given,
          shares: [...acc.shares, [key, given]],
        };
      },
      { left: budget, shares: [] },
    );
    return new Map(shares);
  }

  /**
   * The sections a note has, in the reader's order. Only sections with a
   * story in `picks` are listed.
   */
  sectionsOf(
    picks: readonly FiledStory[],
    prefs: Pick<
      SectionPreferences,
      'briefing_section_order'
    > = DEFAULT_PREFERENCES,
  ): Category[] {
    return this.sectionOrder(prefs).filter((k) =>
      picks.some((p) => p.category === k),
    );
  }

  /**
   * The stories a stored briefing keeps, read back. Anything that does not
   * read as a story with a whole id and a known section is dropped; a value
   * that is not a list reads as none.
   */
  parseStories(stored: string | null): BriefedStory[] {
    if (!stored) {
      return [];
    }
    try {
      const parsed: unknown = JSON.parse(stored);
      return Array.isArray(parsed)
        ? parsed.filter(
            (s: unknown): s is BriefedStory =>
              isObject(s) &&
              Number.isInteger(s['id']) &&
              isMember(CATEGORIES, s['category']),
          )
        : [];
    } catch {
      return [];
    }
  }
}
