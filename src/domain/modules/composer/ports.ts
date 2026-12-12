/**
 * @packageDocumentation
 *
 * What the composer module needs from outside itself. Writing a note needs the
 * Workers AI binding, which the app reads from its environment; the section
 * rules that say which sections a note has; and the text measures (a story's
 * word count and a source's host name), which come from the render layer. Each
 * is a port here, so this module never imports the module or layer that owns
 * them. The shapes of a picked story are declared here too, as the smallest
 * fields this module reads.
 */

import type {
  BriefingLength,
  BriefingStyle,
  Category,
} from '@/domain/modules/composer/model';

/** The parts of a reader's preferences that decide how a note reads. */
export interface Writing {
  /** How long the note runs. */
  readonly briefing_length: BriefingLength;
  /** How the note is written. */
  readonly briefing_style: BriefingStyle;
  /** The Workers AI model the reader chose, or null for the default. */
  readonly briefing_model: string | null;
  /** The order the reader put the sections in; null for the default order. */
  readonly briefing_section_order: readonly string[] | null;
  /** The keyword prompts the reader wrote for their own sections. */
  readonly briefing_prompts: readonly string[];
}

/** The article fields a note's prompt reads: what the story says and where it came from. */
export interface ComposedArticle {
  readonly title: string | null;
  readonly source: string | null;
  readonly url: string;
  readonly published_at: string | null;
  readonly edition: string | null;
  readonly summary: string | null;
  readonly body_text: string | null;
}

/** A picked story as the prompt reads it: its article and what the reader's signals say of it. */
export interface ComposedCandidate {
  readonly article: ComposedArticle;
  /** Whether the reader has read the story. */
  readonly read: boolean;
  /** The classifiers that liked it, as `kind: value`. */
  readonly matches: readonly string[];
  /** The other sources that covered the same story. */
  readonly also: readonly string[];
}

/** A picked story and the section the note files it under. */
export interface ComposedChoice {
  readonly candidate: ComposedCandidate;
  readonly category: Category;
}

/** One call to the model: what it is asked, with which picks and when. */
export interface ModelCall {
  readonly model: string;
  readonly picks: readonly ComposedChoice[];
  readonly prefs: Pick<Writing, 'briefing_length' | 'briefing_style'> &
    Partial<Writing>;
  readonly date: string;
}

/** The section rules a note is laid out by. */
export interface ComposerSections {
  /** The sections a note has, in the reader's order; the default order when none is given. */
  sectionsOf(
    picks: readonly ComposedChoice[],
    prefs?: Pick<Writing, 'briefing_section_order'>,
  ): Category[];
}

/** The text measures a note's prompt uses. */
export interface ComposerText {
  /** The words in a story's text, its body when there is one, else its summary. */
  words(a: ComposedArticle): number;
  /** The host name of a story's address, without a leading `www.`. */
  hostOf(url: string): string;
}

/** What the composer module asks of the rest of the app. */
export interface ComposerPorts {
  /**
   * The Workers AI binding, asked for at each try so a missing binding counts as
   * one failed try, the same as a model error.
   */
  readonly ai: () => Pick<Ai, 'run'>;
  /** The section rules a note is laid out by. */
  readonly sections: ComposerSections;
  /** The text measures a note's prompt uses. */
  readonly text: ComposerText;
  /**
   * How a try waits before the next one. Left out, the composer waits in real
   * time; a test passes a wait that returns at once.
   */
  readonly wait?: (ms: number) => Promise<void>;
}
