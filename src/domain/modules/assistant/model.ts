/**
 * @packageDocumentation
 *
 * What the assistant module keeps of a person's questions to the archive
 * assistant: a conversation and its turns, the preset answers it can reuse, the
 * kinds of AI question it counts, and the rule that names a conversation after its
 * first question.
 */

import { characterCount } from '@/domain/shared/intl';
import type { conversations } from '@/domain/db/schema';

/** Collapses every run of whitespace in a title to one space. */
export const CONVERSATION_TITLE_PATTERN = /\s+/gu;

/** One conversation a person has with the archive assistant, as it is stored. */
export type Conversation = typeof conversations.$inferSelect;

/** A conversation as a list shows it: the same row, listed without its turns. */
export type ConversationSummary = typeof conversations.$inferSelect;

/** A turn of a conversation, with the ids of the articles it cites. */
export interface Message {
  /** The row id of the turn. */
  readonly id: number;
  /** Who wrote the turn. */
  readonly role: 'user' | 'assistant';
  /** The text of the turn. */
  readonly content: string;
  /** The ids of the articles the turn cites; empty for most user turns. */
  readonly citations: readonly number[];
  /** When the turn was stored. */
  readonly created_at: string | null;
}

/**
 * The kinds of AI call counted against a person's daily budget: `answer` for a
 * question about one article, `assistant` for a question in a conversation,
 * `classifier` for a prompt classifier's scoring and `transcription` for speech
 * turned into text. The usage module declares the same union, so the two must be kept equal.
 */
export type UsageKind = 'answer' | 'assistant' | 'classifier' | 'transcription';

/**
 * Splits text into the characters a person sees, so a cut never lands inside
 * one. One shared segmenter is enough because it keeps no state.
 */
export const GRAPHEMES = new Intl.Segmenter();

/** The longest conversation title, in characters. */
export const TITLE_LENGTH = 50;

/**
 * Names a conversation after its first question. It keeps no state, so one
 * instance serves every caller.
 */
export class ConversationTitles {
  /**
   * A conversation's title from its first question: whitespace collapsed, and
   * cut at {@link TITLE_LENGTH} characters with an ellipsis when it is longer.
   *
   * @param question - the first question as the person typed it
   * @returns the title to store
   */
  of(question: string): string {
    const text = question.trim().replaceAll(CONVERSATION_TITLE_PATTERN, ' ');
    return characterCount(text) > TITLE_LENGTH
      ? `${Array.from(GRAPHEMES.segment(text), (part) => part.segment)
          .slice(0, TITLE_LENGTH)
          .join('')}…`
      : text;
  }
}
