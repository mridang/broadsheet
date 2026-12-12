/**
 * @packageDocumentation
 *
 * The fixed text of a briefing: the models a reader may choose to write it
 * with, how each section is headed and described to the model, how long and in
 * what style the note is written, and the limits on the call. The note is plain
 * text, so nothing here carries markup.
 */

import type {
  Choice,
  GlobalSection,
  PersonalSection,
  Preferences,
} from '@/domain/shared/shapes';

/** The model the note is written with when the reader chose none. */
export const BRIEFING_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

/** The Workers AI models a reader may choose to write their note. */
export const BRIEFING_MODELS = [
  BRIEFING_MODEL,
  '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  '@cf/meta/llama-4-scout-17b-16e-instruct',
  '@cf/mistralai/mistral-small-3.1-24b-instruct',
  '@cf/google/gemma-3-12b-it',
] as const;

/** Longest note kept, in characters. */
export const MAX_BRIEFING = 4000;
/** How many times the model is asked, and the wait before each retry (ms). */
export const ATTEMPTS = 3;
export const BACKOFF = 4000;

/** How each fixed section is headed and what the model is told about it. */
export const SECTION_GUIDE: Record<
  PersonalSection | GlobalSection,
  readonly [string, string]
> = {
  widely_covered: [
    'Widely covered',
    'Stories several sources covered. Describe the story itself; do not list the sources.',
  ],
  infrequent: [
    'From quieter sources',
    'Stories from sources that rarely publish. Do not mention how rarely they post.',
  ],
  follow_up: [
    'Follow-ups',
    'New stories from sources the reader has been reading.',
  ],
  classifier_match: [
    'Picked for you',
    'Stories that match what the reader told the paper they like (see MATCHES).',
  ],
  long_read: [
    'Long reads',
    'Longer pieces worth the time; judge length by WORD_COUNT.',
  ],
  top_stories: ['Top stories', 'The most important of the rest.'],
  widely_read: [
    'Most read',
    'What the most readers of the paper opened, beyond the reader’s own feeds. Not the same as Widely covered.',
  ],
  long_reads: [
    'Long reads everyone is reading',
    'Long pieces many readers of the paper opened. Not the same as the reader’s own Long reads.',
  ],
  good_reads: ['Good reads', 'Stories many readers opened and kept.'],
  global_shared: [
    'Most shared',
    'Stories the most readers of the paper shared.',
  ],
};

/** How long the note is, per story and in all. */
export const LENGTHS: Record<Preferences['briefing_length'], string> = {
  short: 'One sentence per story, under 300 words in all.',
  medium: 'One or two sentences per story, under 600 words in all.',
  detailed:
    'Two or three sentences of analysis per story, drawing links between stories where they exist, up to 1000 words in all.',
};

/** How the note is written. */
export const STYLES: Record<Preferences['briefing_style'], string> = {
  editorial:
    'Write flowing prose that explains why each story matters, naming each story as you go.',
  bullets:
    'Write one line per story, each starting with "• " and saying what happened.',
  headlines: 'Write one line per story: just its headline.',
};

/** The parts of the preferences that decide how a note reads. */
export type Writing = Pick<
  Preferences,
  | 'briefing_length'
  | 'briefing_style'
  | 'briefing_model'
  | 'briefing_section_order'
  | 'briefing_prompts'
>;

/** A note as the model wrote it, and what writing it took. */
export interface Composed {
  readonly text: string | null;
  readonly model: string;
  readonly tokens: number | null;
  readonly seconds: number;
}

/** What one answer from the model came to, or nothing when every try failed. */
export interface Reply {
  readonly text: string | null;
  readonly tokens: number | null;
}

/** One call to the model: what it is asked, with which picks and when. */
export interface ModelCall {
  readonly model: string;
  readonly picks: readonly Choice[];
  readonly prefs: Pick<Preferences, 'briefing_length' | 'briefing_style'> &
    Partial<Writing>;
  readonly date: string;
}
