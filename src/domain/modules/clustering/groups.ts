/**
 * @packageDocumentation
 *
 * The union-find behind clustering: which articles have been joined into one
 * story, with a cap on how many one story may hold. It is a value, not a
 * mutable table, so each join returns the groups as they now stand and the
 * caller folds the matches through it.
 */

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
