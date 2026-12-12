/**
 * @packageDocumentation
 *
 * What the sections module reads from outside itself. The section rules need
 * only three fields of a reader's preferences, and a stored story needs only its
 * section, so both are declared here as the smallest shapes the rules use. The
 * module asks no other subject for behaviour, so {@link SectionsPorts} is empty.
 */

import type { Category } from '@/domain/modules/sections/model';

/** The parts of a reader's preferences that decide which sections are on, and in what order. */
export interface SectionPreferences {
  /** Each section the reader turned on or off; an absent one is on. */
  readonly briefing_sections: Readonly<Record<string, boolean>>;
  /** The keyword prompts the reader wrote for their own sections, at most five. */
  readonly briefing_prompts: readonly string[];
  /** The order the reader put the sections in; null for the default order. */
  readonly briefing_section_order: readonly string[] | null;
}

/** A story as the section rules see it: only the section it is filed under. */
export interface FiledStory {
  readonly category: Category;
}

/** The things the sections module asks of the rest of the app: none. */
export type SectionsPorts = Readonly<Record<string, never>>;
