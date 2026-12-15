/**
 * @packageDocumentation
 *
 * The shapes and small value classes of the reading module: what a bulk
 * mark-read covers, the tags on a person's saves, the stories a person has
 * opened, the longest read the module records, and two helpers that turn a
 * saved note into an annotation and date a story. The classes hold no state.
 */

import { tagsOf } from '@/domain/shared/json';

/**
 * Which unread stories a bulk mark-read covers. An absent member covers every
 * story; a present one narrows the mark-read to the stories it names.
 */
export interface ReadScope {
  /** Only stories from these sources. */
  readonly sourceIds?: readonly number[];
  /** Only these stories. */
  readonly articleIds?: readonly number[];
  /** Only stories of this edition. */
  readonly edition?: string;
  /**
   * Only stories that came out strictly before this moment. A story with no
   * known time is left out once a time bound is given.
   */
  readonly before?: string;
  /** Only stories that came out strictly after this moment; see `before`. */
  readonly after?: Date;
}

/** A tag on a person's saves and how many saves carry it. */
export interface TagCount {
  readonly tag: string;
  readonly count: number;
}

/** The stories a person has opened, by article id and by address. */
export interface ReadState {
  readonly ids: ReadonlySet<number>;
  readonly urls: ReadonlySet<string>;
}

/**
 * The most seconds one read counts for. However long a story stays open, a
 * read is recorded as no more than this many seconds.
 */
export const MAX_READ_SECONDS = 20 * 60;

/**
 * Turns the note and highlights a person kept on a story into the annotation an
 * assistant passage carries. The class holds no state, so one instance serves
 * every caller.
 */
export class SavedNotes {
  /**
   * A saver's note and highlights as a passage's annotation, when there are
   * any. Highlights are quoted and separated by semicolons, one line per part.
   *
   * @param notes - the note the person wrote, or null for none
   * @param highlights - the stored JSON array of highlighted passages
   * @returns the annotation, or an empty object when there is nothing to say
   */
  annotation(
    notes: string | null,
    highlights: string,
  ): { annotation?: string } {
    const marked = tagsOf(highlights);
    const quotedHighlights = marked.map((h) => `"${h}"`).join('; ');
    const parts = [
      notes ? `Note: ${notes}` : '',
      marked.length > 0 ? `Highlights: ${quotedHighlights}` : '',
    ].filter(Boolean);
    return parts.length > 0 ? { annotation: parts.join('\n') } : {};
  }
}

/**
 * Dates a story by when it came out. The class holds no state. It takes only
 * the two columns it reads, so any row that carries them can be dated.
 */
export class StoryClock {
  /**
   * When a story came out, in ms: its published time, else when it was fetched
   * (SQLite's UTC `YYYY-MM-DD HH:MM:SS`); NaN when neither is known.
   *
   * @param story - the two stored times of the story
   * @returns the time in milliseconds since the epoch, or NaN
   */
  time(story: {
    readonly published_at: string | null;
    readonly fetched_at: string | null;
  }): number {
    if (story.published_at) {
      return Date.parse(story.published_at);
    }
    return story.fetched_at
      ? Date.parse(`${story.fetched_at.replace(' ', 'T')}Z`)
      : Number.NaN;
  }
}
