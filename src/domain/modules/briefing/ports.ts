/**
 * @packageDocumentation
 *
 * What the briefing module needs from outside itself. Laying out a note needs
 * to know which sections are on, their order and how the story budget is shared
 * among them. Those rules belong to the sections module, so they arrive as a
 * port and this module never imports it.
 */

import type { Category, Preferences } from '@/domain/shared/shapes';

/** The section rules a note's selection leans on. */
export interface BriefingSections {
  /** Whether a section is on for this reader. */
  sectionOn(
    key: Category,
    prefs: Pick<Preferences, 'briefing_sections' | 'briefing_prompts'>,
  ): boolean;
  /** Every section in the reader's order, then any they left out. */
  sectionOrder(prefs: Pick<Preferences, 'briefing_section_order'>): Category[];
  /** Share `budget` stories among `sections` in order. */
  allocate(
    budget: number,
    sections: readonly Category[],
  ): Map<Category, number>;
}

/** What the briefing module asks of the rest of the app. */
export interface BriefingPorts {
  /** The section rules, from the sections module. */
  readonly sections: BriefingSections;
}
