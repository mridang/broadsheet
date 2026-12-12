/**
 * @packageDocumentation
 *
 * The limits and shapes that decide what a briefing covers: how many stories it
 * may take from one source, how many a keyword or site-wide section adds, when a
 * source counts as rarely publishing, and when a story counts as a long read.
 * The numbers are the paper's own; a reader cannot change them. The section
 * lists are copies of the sections module's lists, which that module owns; a
 * test keeps each copy equal to its original.
 */

/** Stories a month at or under which a source counts as rarely publishing. */
export const INFREQUENT = 30;
/** Words from which a story counts as a long read. */
export const LONG_READ = 800;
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

/**
 * The personal sections, in the order a story is filed under the first that
 * fits. A copy of the sections module's list.
 */
export const PERSONAL_SECTIONS = [
  'widely_covered',
  'infrequent',
  'follow_up',
  'classifier_match',
  'long_read',
  'top_stories',
] as const;

/** The site-wide sections. A copy of the sections module's list. */
export const GLOBAL_SECTIONS = [
  'widely_read',
  'long_reads',
  'good_reads',
  'global_shared',
] as const;

/** The reader's own keyword sections. A copy of the sections module's list. */
export const CUSTOM_SECTIONS = [
  'custom_1',
  'custom_2',
  'custom_3',
  'custom_4',
  'custom_5',
] as const;

/** A section the paper files a story under by itself. */
export type PersonalSection = (typeof PERSONAL_SECTIONS)[number];

/** A section every reader of the paper shares. */
export type GlobalSection = (typeof GLOBAL_SECTIONS)[number];

/** A section a reader fills with one of their own keyword prompts. */
export type CustomSection = (typeof CUSTOM_SECTIONS)[number];

/** One section a briefing story is filed under. */
export type Category = PersonalSection | GlobalSection | CustomSection;

/**
 * The reader's selection defaults for the parts of a selection they left out.
 * They match the preferences module's defaults for the same fields.
 */
export const SELECTION_DEFAULTS = {
  briefing_include_read: false,
  briefing_sections: {},
  briefing_section_order: null,
  briefing_prompts: [],
} as const;

/**
 * The article fields a briefing reads, and passes on to the writer. The full
 * article row has more; a candidate keeps every field a caller of the briefing
 * needs, so any article row fits here as it is.
 */
export interface BriefedArticle {
  readonly id: number;
  readonly source_id: number;
  readonly url: string;
  readonly title: string | null;
  readonly source: string | null;
  readonly image: string | null;
  readonly summary: string | null;
  readonly body_text: string | null;
  readonly published_at: string | null;
  readonly edition: string | null;
  readonly points: number | null;
  readonly cluster_id: number | null;
}

/** What is known about one story a briefing might cover. */
export interface Candidate {
  readonly article: BriefedArticle;
  /** Whether a classifier likes it (dislikes never get here). */
  readonly liked: boolean;
  /** Whether a classifier likes its source, which the `focus` filter keeps. */
  readonly source_liked?: boolean;
  /** The classifiers that liked it, as `kind: value`. */
  readonly matches: readonly string[];
  readonly read: boolean;
  /** How many sources covered its story, and the others' names. */
  readonly coverage: number;
  readonly also: readonly string[];
  /** Stories its source published in the last 30 days. */
  readonly monthly: number;
  /** Whether the reader has read other stories from its source. */
  readonly followed_up: boolean;
}

/** A story a briefing covers and the section it is filed under. */
export interface Choice {
  readonly candidate: Candidate;
  readonly category: Category;
}

/** Extra stories for the keyword and site-wide sections, by section. */
export type ExtraSections = ReadonlyMap<
  CustomSection | GlobalSection,
  readonly Candidate[]
>;

const WORD_COUNT_PATTERN = /\s+/u;

/**
 * Measures a story's length in words. It keeps no state, so one instance
 * serves every caller.
 */
export class StoryLength {
  /**
   * Words in a story's text: its body when there is one, else its summary.
   * A story with neither has no words.
   */
  words(a: Pick<BriefedArticle, 'body_text' | 'summary'>): number {
    const text = a.body_text || a.summary || '';
    return text.split(WORD_COUNT_PATTERN).filter(Boolean).length;
  }
}
