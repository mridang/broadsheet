/**
 * @packageDocumentation
 *
 * Finding the same story told by different sources. A title is compared first:
 * two stories whose titles normalise the same, or share most of their
 * significant words, are one story, and a same-source copy with the same title
 * joins too. Then meaning: stories from different sources whose embeddings are
 * close join when their titles also share enough words. Candidate pairs come
 * from an index of shared title words, skipping words too common to tell
 * stories apart. Matches merge by union-find into clusters of at most
 * {@link MAX_CLUSTER} stories. The article vectors themselves are read and
 * written by {@link ClusterVectors}.
 */

import { UnionFind } from '@/domain/modules/clustering/groups';
import {
  COMMON_WORD,
  MAX_CLUSTER,
  SAME_STORY,
} from '@/domain/modules/clustering/model';
import { ClusterVectors } from '@/domain/modules/clustering/vectors';
import type { ClusterItem } from '@/domain/modules/clustering/model';
import type { ClusteringPorts } from '@/domain/modules/clustering/ports';

/**
 * Compares stories to group the same one told more than once. The titles come
 * from the titles module through the ports, so this service never imports it.
 */
export class ClusteringService {
  /** Reads and writes the article vectors that the comparisons use. */
  readonly vectors = new ClusterVectors();

  /**
   * @param ports - the title comparisons and the shortest title an exact match counts for
   */
  constructor(readonly ports: ClusteringPorts) {}

  /**
   * The date `days` days before a YYYY-MM-DD date, as YYYY-MM-DD. A negative
   * count steps forward.
   */
  daysBefore(date: string, days: number): string {
    return new Date(Date.parse(`${date}T00:00:00Z`) - days * 86_400_000)
      .toISOString()
      .slice(0, 10);
  }

  /** The cosine similarity of two vectors (0 when either is all zeros). */
  cosine(a: readonly number[], b: readonly number[]): number {
    const terms = Array.from(
      { length: Math.min(a.length, b.length) },
      (_, index) => ({
        x: a[index] ?? 0,
        y: b[index] ?? 0,
      }),
    );
    const dot = terms.reduce((sum, { x, y }) => sum + x * y, 0);
    const na = terms.reduce((sum, { x }) => sum + x * x, 0);
    const nb = terms.reduce((sum, { y }) => sum + y * y, 0);
    return na && nb ? dot / Math.sqrt(na * nb) : 0;
  }

  /**
   * Every pair of items that share a title word not too common to count. A
   * pair appears once, however many words the two share.
   */
  candidatePairs(words: readonly ReadonlySet<string>[]): [number, number][] {
    const index = Map.groupBy(
      words.flatMap((set, at) => Array.from(set, (w) => ({ w, at }))),
      ({ w }) => w,
    );
    const pairs = index
      .values()
      .map((group) => group.map(({ at }) => at))
      .filter((members) => members.length <= COMMON_WORD)
      .flatMap((members) =>
        members.flatMap((first, x) =>
          members
            .slice(x + 1)
            .map((second): [number, number] => [first, second]),
        ),
      )
      .toArray();
    return [
      ...new Map(pairs.map((pair) => [`${pair[0]}:${pair[1]}`, pair])).values(),
    ];
  }

  /**
   * Group the same story told more than once. Exact titles join whatever their
   * source; fuzzy titles and close embeddings (at least `threshold` similar,
   * confirmed by shared title words) join only across sources. Returns groups
   * of article ids that span two or more sources, each at most
   * {@link MAX_CLUSTER} long.
   */
  clusterGroups(
    items: readonly ClusterItem[],
    threshold: number = SAME_STORY,
  ): number[][] {
    const { titles, minTitleLength } = this.ports;
    const words = items.map((it) =>
      titles.significantWords(it.title, it.feed_title),
    );
    const keys = items.map((it) => titles.normaliseTitle(it.title));
    const firstOf = new Map(
      keys.map((key, index): [string, number] => [key, index]).toReversed(),
    );
    const exactPairs = keys.flatMap((key, index): [number, number][] => {
      const first = firstOf.get(key);
      return key.length >= minTitleLength &&
        first !== undefined &&
        first !== index
        ? [[first, index]]
        : [];
    });
    const fuzzyPairs = this.candidatePairs(words).filter(([index, index3]) => {
      const a = items[index];
      const b = items[index3];
      if (!a || !b || a.source_id === b.source_id) {
        return false;
      }
      const wa = words[index] ?? new Set<string>();
      const wb = words[index3] ?? new Set<string>();
      const close =
        a.vector && b.vector && this.cosine(a.vector, b.vector) >= threshold;
      return (
        titles.fuzzyMatch(wa, wb) ||
        (close === true && titles.relatedMatch(wa, wb))
      );
    });
    const groups = [exactPairs, fuzzyPairs]
      .flat()
      .reduce(
        (merged, [first, second]) => merged.union(first, second),
        UnionFind.of(items.length, MAX_CLUSTER),
      );
    const byRoot = Map.groupBy([...items.keys()], (index) =>
      groups.rootOf(index),
    );
    return byRoot
      .values()
      .filter(
        (members) =>
          new Set(members.map((index) => items[index]?.source_id)).size > 1,
      )
      .map((members) => members.map((index) => items[index]?.id ?? 0))
      .toArray();
  }
}
