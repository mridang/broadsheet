/**
 * @packageDocumentation
 *
 * A heading is a section a person groups their feeds under: a named, nestable
 * heading with its own position and an optional icon and auto mark-read setting.
 * The module owns the `sections` table. {@link SectionTree} orders the sections
 * in page order and names each one by its path, and keeps no state.
 */

import type { sections } from '@/domain/db/schema';

/** A heading a person groups their feeds under. */
export type Section = typeof sections.$inferSelect;

/**
 * The parts of a section a person can change; a null parent is top level and
 * null days inherit.
 */
export interface SectionChanges {
  readonly name?: string;
  readonly position?: number;
  readonly parent_id?: number | null;
  /** The icon as stored JSON, or null for none. */
  readonly icon?: string | null;
  readonly auto_mark_read_days?: number | null;
}

/** Reads the nesting of a person's sections: the page order, the sections under one, and the heading a section prints under. It keeps no state. */
export class SectionTree {
  /**
   * Sections in page order: top-level ones in the order given, each followed by
   * the sections nested under it. A section whose parent is gone counts as top
   * level.
   */
  order(rows: readonly Section[]): Section[] {
    const ids = new Set(rows.map((s) => s.id));
    const children = Map.groupBy(rows, (s) =>
      s.parent_id !== null && ids.has(s.parent_id) ? s.parent_id : null,
    );
    type Walk = { readonly out: Section[]; readonly seen: ReadonlySet<number> };
    const visit = (parent: number | null, seen: ReadonlySet<number>): Walk =>
      (children.get(parent) ?? []).reduce<Walk>(
        (walk, s) => {
          if (walk.seen.has(s.id)) {
            return walk;
          }
          const below = visit(s.id, new Set(walk.seen).add(s.id));
          return { out: [...walk.out, s, ...below.out], seen: below.seen };
        },
        { out: [], seen },
      );
    const { out, seen } = visit(null, new Set());
    return [...out, ...rows.filter((s) => !seen.has(s.id))];
  }

  /** The ids of `id` and every section nested under it, however deep. */
  descendants(all: readonly Section[], id: number): Set<number> {
    const grow = (found: ReadonlySet<number>): ReadonlySet<number> => {
      const next = found.union(
        new Set(
          all.flatMap((s) =>
            s.parent_id !== null && found.has(s.parent_id) ? [s.id] : [],
          ),
        ),
      );
      return next.size === found.size ? found : grow(next);
    };
    return new Set(grow(new Set([id])));
  }

  /**
   * The names of a section and the sections it is in, outermost first. A loop
   * stops where it comes back round.
   */
  names(all: readonly Section[], id: number): string[] {
    const byId = new Map(all.map((s) => [s.id, s]));
    const walk = (
      at: Section | undefined,
      seen: ReadonlySet<number>,
    ): string[] =>
      !at || seen.has(at.id)
        ? []
        : [
            ...walk(
              at.parent_id === null ? undefined : byId.get(at.parent_id),
              new Set(seen).add(at.id),
            ),
            at.name,
          ];
    return walk(byId.get(id), new Set());
  }

  /** A section's heading: its name after the names of the sections it is in. */
  path(all: readonly Section[], id: number): string {
    return this.names(all, id).join(' · ');
  }
}
