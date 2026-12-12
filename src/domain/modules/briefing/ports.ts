/**
 * @packageDocumentation
 *
 * What the briefing module needs from outside itself. Picking a note needs three
 * things it does not own: the section rules (which sections are on, their order,
 * and how the story budget is shared among them), the scoring rules that weigh a
 * story's points, image and length and its source coverage, and the slice of a
 * reader's preferences that decides what a note covers. The section rules belong
 * to the sections module and the scoring to the render layer, so both arrive
 * through ports and this module never imports them.
 */

import type { Category } from '@/domain/modules/briefing/model';

/** The parts of a reader's preferences that decide what a note covers. */
export interface Selection {
  /** How many stories the note covers. */
  readonly briefing_story_count: number;
  /** `unread` picks from unread stories; `focus` keeps only sources the reader likes. */
  readonly briefing_read_filter: 'unread' | 'focus';
  /** Whether read stories may be picked too. */
  readonly briefing_include_read: boolean;
  /** Each section the reader turned on or off; an absent one is on. */
  readonly briefing_sections: Readonly<Record<string, boolean>>;
  /** The order the reader put the sections in; null for the default order. */
  readonly briefing_section_order: readonly string[] | null;
  /** The keyword prompts the reader wrote for their own sections. */
  readonly briefing_prompts: readonly string[];
}

/** The article fields the scoring rules read. */
export interface ScoredArticle {
  /** Points on the source, such as a Hacker News score. */
  readonly points: number | null;
  /** The story's image address, when it has one. */
  readonly image: string | null;
  /** The story's summary, whose length the score penalises when it is thin. */
  readonly summary: string | null;
}

/** The section rules a note's selection leans on. */
export interface BriefingSections {
  /** Whether a section is on for this reader. */
  sectionOn(
    key: Category,
    prefs: Pick<Selection, 'briefing_sections' | 'briefing_prompts'>,
  ): boolean;
  /** Every section in the reader's order, then any they left out. */
  sectionOrder(prefs: Pick<Selection, 'briefing_section_order'>): Category[];
  /** Share `budget` stories among `sections` in order. */
  allocate(
    budget: number,
    sections: readonly Category[],
  ): Map<Category, number>;
}

/** The scoring rules that rank a story for a note. */
export interface BriefingScores {
  /** How much a story's own prominence counts: points, an image and its text length. */
  weight(a: ScoredArticle): number;
  /** The boost a story gets for being covered by `sources` sources. */
  coverageBoost(sources: number): number;
}

/** What the briefing module asks of the rest of the app. */
export interface BriefingPorts {
  /** The section rules, from the sections module. */
  readonly sections: BriefingSections;
  /** The scoring rules, from the render layer. */
  readonly scores: BriefingScores;
}
