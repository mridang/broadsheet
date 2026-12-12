/**
 * @packageDocumentation
 *
 * The limits and shapes that decide what a briefing covers: how many stories
 * it may take from one source, how many a keyword or site-wide section adds,
 * when a source counts as rarely publishing, and when a story counts as a long
 * read. The numbers are the paper's own; a reader cannot change them.
 */

import type {
  Candidate,
  CustomSection,
  GlobalSection,
  Preferences,
} from '@/domain/shared/shapes';

/** Fewest stories worth a note; fewer and none is written. */
export const MIN_BRIEFED = 3;
/** Most stories one source contributes to a note. */
export const PER_SOURCE = 3;
/** Stories a keyword section reserves beyond the budget. */
export const PER_PROMPT = 2;
/** Stories a site-wide section adds, outside the budget. */
export const PER_GLOBAL = 3;
/** Most keyword sections a reader may write. */
export const MAX_PROMPTS = 5;
/** Longest keyword prompt, in characters. */
export const MAX_PROMPT_LENGTH = 500;
/** Stories a month at or under which a source counts as rarely publishing. */
export const INFREQUENT = 30;
/** Words from which a story counts as a long read. */
export const LONG_READ = 800;

/** Defaults for the parts of {@link Selection} a caller leaves out. */
export const SELECTION_DEFAULTS = {
  briefing_include_read: false,
  briefing_sections: {},
  briefing_section_order: null,
  briefing_prompts: [],
} as const;

/** The parts of the preferences that decide what a note covers. */
export type Selection = Pick<
  Preferences,
  | 'briefing_story_count'
  | 'briefing_read_filter'
  | 'briefing_include_read'
  | 'briefing_sections'
  | 'briefing_section_order'
  | 'briefing_prompts'
>;

/** Extra stories for the keyword and site-wide sections, by section. */
export type ExtraSections = ReadonlyMap<
  CustomSection | GlobalSection,
  readonly Candidate[]
>;
