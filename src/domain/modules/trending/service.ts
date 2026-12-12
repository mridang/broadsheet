/**
 * @packageDocumentation
 *
 * How the trending lists are ranked and classified, after NewsBlur's
 * `RTrendingStory` and `RTrendingSubscription`: each story's readers are
 * scored per list, the ranked list is sorted by those scores, and a follow
 * counts less the older it is. The service holds no state and reads no
 * database; the repository that gathers the rows lives with the read model.
 */

import {
  DOMAIN_OF_PATTERN,
  GOOD_READ_FALLBACK_READERS,
  GOOD_READ_SECONDS,
  MIN_GOOD_WORDS,
  MIN_LONG_WORDS,
  MIN_PEOPLE,
  MIN_READ_SECONDS,
  TITLE_PUNCTUATION_PATTERN,
  TITLE_SEPARATOR_PATTERN,
  TITLE_SPACE_PATTERN,
  TOPIC_KEYWORDS,
} from '@/domain/modules/trending/model';
import { MAX_READ_SECONDS } from '@/domain/shared/shapes';
import type {
  Activity,
  ListOrder,
  Ranked,
} from '@/domain/modules/trending/model';

/** Ranks stories for the trending lists and classifies them. */
export class TrendingService {
  /**
   * Score a story for a list, or undefined when it does not make it. `count`
   * is what the API shows: people, or seconds for `read_time`.
   */
  rank(order: ListOrder, a: Activity): Ranked | undefined {
    const capped = a.seconds.map((s) => Math.min(s, MAX_READ_SECONDS));
    const sum = (list: readonly number[]) => list.reduce((t, s) => t + s, 0);
    const second = (list: readonly number[]) =>
      list.toSorted((x, y) => y - x)[1] ?? 0;
    switch (order) {
      case 'reads': {
        return capped.length >= MIN_PEOPLE
          ? {
              id: a.id,
              count: capped.length,
              keys: [capped.length, sum(capped)],
            }
          : undefined;
      }
      case 'saves': {
        return a.savers >= MIN_PEOPLE
          ? { id: a.id, count: a.savers, keys: [a.savers] }
          : undefined;
      }
      case 'read_time': {
        const timed = capped.filter((s) => s >= MIN_READ_SECONDS);
        return timed.length >= MIN_PEOPLE
          ? { id: a.id, count: sum(timed), keys: [sum(timed), timed.length] }
          : undefined;
      }
      case 'long_reads': {
        if (a.words < MIN_LONG_WORDS) {
          return undefined;
        }
        const deep = capped.filter((s) => s >= this.neededSeconds(a.words));
        return deep.length >= MIN_PEOPLE
          ? { id: a.id, count: deep.length, keys: [second(deep), deep.length] }
          : undefined;
      }
      case 'good_reads': {
        if (a.words < MIN_GOOD_WORDS) {
          return undefined;
        }
        const deep = capped.filter((s) => s >= GOOD_READ_SECONDS);
        const qualifies =
          deep.length >= MIN_PEOPLE &&
          (a.savers >= 1 || deep.length >= GOOD_READ_FALLBACK_READERS);
        return qualifies
          ? {
              id: a.id,
              count: deep.length,
              keys: [a.savers ? 1 : 0, second(deep), deep.length],
            }
          : undefined;
      }
      default: {
        return undefined;
      }
    }
  }

  /**
   * Compare two ranked stories for sorting: the higher keys first, and when
   * every key is level, the newer story (the higher id) first.
   */
  byRank(a: Ranked, b: Ranked): number {
    return (
      Array.from(
        { length: Math.max(a.keys.length, b.keys.length) },
        (_, index) => (b.keys[index] ?? 0) - (a.keys[index] ?? 0),
      ).find(Boolean) ?? b.id - a.id
    );
  }

  /** Seconds a long story of `words` must be read for: a quarter of its time, 45s to 3m. */
  neededSeconds(words: number): number {
    const estimated = Math.max(60, (words / 240) * 60);
    return Math.floor(Math.min(180, Math.max(45, estimated * 0.25)));
  }

  /** How much a follow `daysAgo` counts for, over a window of `days`. */
  decayWeight(days: number, daysAgo: number): number {
    const tables = new Map([
      [1, [1]],
      [7, [1, 0.85, 0.7, 0.55, 0.4, 0.3, 0.2]],
      [
        30,
        [
          1, 0.97, 0.93, 0.9, 0.87, 0.83, 0.8, 0.77, 0.73, 0.7, 0.67, 0.63, 0.6,
          0.57, 0.53, 0.5, 0.47, 0.43, 0.4, 0.37, 0.33, 0.3, 0.27, 0.23, 0.2,
          0.17, 0.13, 0.1, 0.07, 0.03,
        ],
      ],
    ]);
    const table = tables.get(days);
    if (table) {
      return table[daysAgo] ?? 0;
    }
    if (daysAgo >= days) {
      return 0;
    }
    return Math.max(0.03, 1 - (daysAgo * 0.97) / Math.max(days - 1, 1));
  }

  /** A story's topic from its title, or `other`. */
  topicOf(title: string): string {
    const text = title.toLowerCase();
    return (
      TOPIC_KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0] ?? 'other'
    );
  }

  /** A title folded for spotting the same story twice. */
  titleKey(title: string): string {
    return title
      .toLowerCase()
      .trim()
      .replaceAll(TITLE_SEPARATOR_PATTERN, ' ')
      .replaceAll(TITLE_PUNCTUATION_PATTERN, '')
      .replaceAll(TITLE_SPACE_PATTERN, ' ');
  }

  /** The site a story or feed address is on, without `www.`. */
  domainOf(url: string): string {
    try {
      return new URL(url.includes('://') ? url : `https://${url}`).hostname
        .toLowerCase()
        .replace(DOMAIN_OF_PATTERN, '');
    } catch {
      return '';
    }
  }
}
