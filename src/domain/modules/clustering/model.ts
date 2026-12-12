/**
 * @packageDocumentation
 *
 * The numbers and shapes behind story clustering. A pair of stories counts as
 * one story only when their embeddings are close enough (`SAME_STORY`), and a
 * cluster is capped and kept for a fixed time, so the scoring and the sweep
 * that forgets old clusters judge by the same figures. The union-find that
 * joins matches into capped clusters sits here too: it is a value, not a
 * mutable table, so each join returns the groups as they now stand.
 */

/** How similar (cosine) two articles must be to count as one story. */
export const SAME_STORY = 0.86;

/** How many days back a story may find its copies (NewsBlur's 120 hours). */
export const LOOKBACK_DAYS = 5;

/** How many days a cluster is kept before it is forgotten. */
export const CLUSTER_TTL_DAYS = 14;

/** The most stories one cluster holds. */
export const MAX_CLUSTER = 10;

/** A title word in more stories than this is too common to pair them by. */
export const COMMON_WORD = 50;

/**
 * An article as clustering compares it: its title, its source's title and its
 * embedding, when one is known. Without a vector it can still join a story by
 * an exact or fuzzy title match.
 */
export interface ClusterItem {
  readonly id: number;
  readonly source_id: number;
  readonly title: string | null;
  readonly feed_title?: string | null;
  readonly vector?: readonly number[];
}

/**
 * Union-find over indexes, refusing a join that would pass `cap` members. A
 * join returns new groups, so a run of matches reads as one fold.
 */
export class UnionFind {
  readonly #parent: readonly number[];
  readonly #size: readonly number[];

  private constructor(
    parent: readonly number[],
    size: readonly number[],
    readonly cap: number,
  ) {
    this.#parent = parent;
    this.#size = size;
  }

  /** Every index of `n` in a group of its own, each group capped at `cap`. */
  static of(n: number, cap: number): UnionFind {
    return new UnionFind(
      Array.from({ length: n }, (_, index) => index),
      Array.from({ length: n }, () => 1),
      cap,
    );
  }

  /** The root index of the group `index` belongs to. */
  rootOf(index: number): number {
    const parent = this.#parent[index] ?? index;
    return parent === index ? index : this.rootOf(parent);
  }

  /**
   * The groups with `index` and `other` joined. When the join would pass the
   * cap, or the two are already one group, these groups come back unchanged.
   */
  union(index: number, other: number): UnionFind {
    const a = this.rootOf(index);
    const b = this.rootOf(other);
    if (a === b) {
      return this;
    }
    const size = (this.#size[a] ?? 1) + (this.#size[b] ?? 1);
    if (size > this.cap) {
      return this;
    }
    return new UnionFind(
      this.#parent.with(b, a),
      this.#size.with(a, size),
      this.cap,
    );
  }
}

/** An article of one edition as clustering compares it. */
export interface Clusterable {
  readonly id: number;
  readonly source_id: number;
  readonly title: string | null;
  readonly summary: string | null;
  /** The source's own title, whose words say nothing about the story. */
  readonly feed_title: string | null;
}
