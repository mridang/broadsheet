/**
 * @packageDocumentation
 *
 * Comparing headlines, as NewsBlur does to find the same story in two feeds.
 * A title is normalised (lowercase, no punctuation) and reduced to its
 * significant words (no stopwords, numbers, one-letter words, or words of the
 * feed's own name), lightly stemmed. Two titles match when they normalise the
 * same, or when enough of the shorter title's words appear in the other.
 */

import {
  FUZZY_MIN_OVERLAP,
  FUZZY_MIN_SHARED,
  FUZZY_MIN_WORDS,
  MIN_TITLE_LENGTH,
  RELATED_MIN_OVERLAP,
  RELATED_MIN_SHARED,
} from '@/domain/modules/titles/model';
import type { TitleOverlap, TitleTier } from '@/domain/modules/titles/model';

const NORMALISE_TITLE_PATTERN = /[-/]/gu;
const NORMALISE_TITLE_PATTERN_2 = /[^\p{L}\p{N}\s]/gu;
const NORMALISE_TITLE_PATTERN_3 = /\s+/gu;
const SIGNIFICANT_WORDS_PATTERN = /^\d+$/u;

const STOPWORDS = new Set(
  (
    'a about after all also an and any are as at be been but by can could did ' +
    'do does for from had has have he her his how if in into is it its just ' +
    'more most new no not now of on one or our out over says she so than that ' +
    'the their them then there these they this to up us was we were what when ' +
    'which who why will with would you your'
  ).split(' '),
);

/** A word with a plural "s" taken off ("ss" and short words kept). */
const stem = (word: string): string =>
  word.length > 3 && word.endsWith('s') && !word.endsWith('ss')
    ? word.slice(0, -1)
    : word;

/** Compares headlines to find the same story told by different feeds. */
export class TitlesService {
  /** A title lowercased, hyphens and slashes as spaces, punctuation gone. */
  normaliseTitle(title: string | null): string {
    return (title ?? '')
      .toLowerCase()
      .replaceAll(NORMALISE_TITLE_PATTERN, ' ')
      .replaceAll(NORMALISE_TITLE_PATTERN_2, '')
      .replaceAll(NORMALISE_TITLE_PATTERN_3, ' ')
      .trim();
  }

  /**
   * The words of a title that say what the story is about. Words that appear
   * in the feed's own name are left out, so "The Verge" does not make every
   * Verge story share a word.
   */
  significantWords(
    title: string | null,
    feedTitle: string | null = null,
  ): Set<string> {
    const own = new Set(
      this.normaliseTitle(feedTitle)
        .split(' ')
        .map((w) => stem(w)),
    );
    return new Set(
      this.normaliseTitle(title)
        .split(' ')
        .filter(
          (w) =>
            w.length > 1 &&
            !SIGNIFICANT_WORDS_PATTERN.test(w) &&
            !STOPWORDS.has(w),
        )
        .map((w) => stem(w))
        .filter((w) => !own.has(w)),
    );
  }

  /** The words two sets share, and that count over the smaller set's size. */
  overlap(a: ReadonlySet<string>, b: ReadonlySet<string>): TitleOverlap {
    const shared = [...a].filter((w) => b.has(w)).length;
    const smaller = Math.min(a.size, b.size);
    return { shared, coefficient: smaller ? shared / smaller : 0 };
  }

  /**
   * Whether two titles normalise to the same text. Text shorter than
   * `MIN_TITLE_LENGTH` never matches, so a headline like "Update" cannot join
   * unrelated stories.
   */
  sameTitle(a: string | null, b: string | null): boolean {
    const x = this.normaliseTitle(a);
    return x.length >= MIN_TITLE_LENGTH && x === this.normaliseTitle(b);
  }

  /**
   * Whether two word sets are close enough for a fuzzy title match: both need
   * `FUZZY_MIN_WORDS` words, with enough shared and enough overlap.
   */
  fuzzyMatch(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
    if (a.size < FUZZY_MIN_WORDS || b.size < FUZZY_MIN_WORDS) {
      return false;
    }
    const { shared, coefficient } = this.overlap(a, b);
    return shared >= FUZZY_MIN_SHARED && coefficient >= FUZZY_MIN_OVERLAP;
  }

  /** Whether two word sets share enough to confirm a match the embeddings found. */
  relatedMatch(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
    const { shared, coefficient } = this.overlap(a, b);
    return shared >= RELATED_MIN_SHARED && coefficient >= RELATED_MIN_OVERLAP;
  }

  /**
   * How two headlines relate: 'title' when they match exactly or fuzzily, else
   * 'related'. Callers use it to tell a copy of a story from one that only
   * the meaning of the text joins.
   */
  matchTier(a: string | null, b: string | null): TitleTier {
    return this.sameTitle(a, b) ||
      this.fuzzyMatch(this.significantWords(a), this.significantWords(b))
      ? 'title'
      : 'related';
  }
}
