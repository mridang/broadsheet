/**
 * @packageDocumentation
 *
 * The numbers and shapes behind the trending lists. Each story's readers are
 * scored per list, and the thresholds here decide who counts: how long a read
 * must last, how many people must be behind a story, and how long a list is
 * kept before it is spread out. Pure data, so a list can be tuned in one place.
 */

/** The fewest distinct people behind anything trending. */
export const MIN_PEOPLE = 2;

/** Reads shorter than this many seconds do not count as time spent. */
export const MIN_READ_SECONDS = 3;

/** A deep read, for long and good reads: at least this many seconds. */
export const GOOD_READ_SECONDS = 30;

/** Good reads with no save need this many deep readers instead. */
export const GOOD_READ_FALLBACK_READERS = 4;

/** The fewest words of a long read. */
export const MIN_LONG_WORDS = 600;

/** The fewest words of a good read. */
export const MIN_GOOD_WORDS = 250;

/** How many stories each list keeps before it is spread out. */
export const LIST_SIZE = {
  reads: 200,
  read_time: 200,
  saves: 200,
  long_reads: 2000,
  good_reads: 2000,
} as const;

/** New followers need this weighted score to make a feed trend. */
export const MIN_FOLLOW_SCORE = 4;

/** Words that put a story in a topic, first match wins. */
export const TOPIC_KEYWORDS: readonly (readonly [string, RegExp])[] = [
  [
    'technology',
    /\b(ai|android|code|developer|hack|security|software|technology|windows)\b/u,
  ],
  [
    'science',
    /\b(astronomy|biology|climate|earth|medicine|physics|science|space|weather)\b/u,
  ],
  ['sports & games', /\b(football|game|gaming|soccer|sport|world cup|xbox)\b/u],
  [
    'business & work',
    /\b(business|economy|finance|job|labor|money|tax|trade|work)\b/u,
  ],
  [
    'politics & law',
    /\b(court|democracy|election|government|law|politics|senate|trump)\b/u,
  ],
  ['culture & history', /\b(art|book|culture|film|history|music|reading)\b/u],
];

/** Characters a title folds into a space, so `a-b` and `a/b` match `a b`. */
export const TITLE_SEPARATOR_PATTERN = /[-/]/gu;

/** Characters a title key drops: anything that is not a letter, digit, `_` or space. */
export const TITLE_PUNCTUATION_PATTERN = /[^\p{L}\p{N}_\s]/gu;

/** Runs of whitespace a title key collapses to one space. */
export const TITLE_SPACE_PATTERN = /\s+/gu;

/** The `www.` a site address may start with, which is dropped. */
export const DOMAIN_OF_PATTERN = /^www\./u;

/** What the lists rank by. */
export type ListOrder = keyof typeof LIST_SIZE;

/** One story's activity in the window, as the repository gathers it. */
export interface Activity {
  readonly id: number;
  /** Seconds each person spent (one entry per reader); empty for saves. */
  readonly seconds: readonly number[];
  /** People who saved it in the window. */
  readonly savers: number;
  readonly words: number;
}

/** A story's place in a list: its count, and the keys it sorts by. */
export interface Ranked {
  readonly id: number;
  readonly count: number;
  readonly keys: readonly number[];
}
