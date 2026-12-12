/**
 * @packageDocumentation
 *
 * The rows the subscriptions module returns: a person's sections and feeds, the
 * statistics of a source, the edits a person may make, and the feed recommendations
 * put forward for everyone. {@link SectionTree} orders and names sections, and
 * {@link FeedFiling} files feeds in them. Both keep no state.
 */

import type { feedRecommendations, sections } from '@/domain/db/schema';

/** A heading a person groups their feeds under. */
export type Section = typeof sections.$inferSelect;

/**
 * A feed a person follows: their subscription (whose id it carries) joined to
 * its source. `title` is their own name for it, else the source's.
 */
export interface Feed {
  readonly id: number;
  readonly user_id: number;
  readonly source_id: number;
  readonly section_id: number | null;
  readonly url: string;
  readonly title: string | null;
  /** Out of the paper now: muted, and the mute has not run out. */
  readonly muted: boolean;
  /** When a timed mute runs out (SQLite UTC); null when there is none. */
  readonly muted_until: string | null;
  readonly position: number;
  /** Every section the feed sits in, the one it prints under first. */
  readonly section_ids: readonly number[];
  /** The person's own icon for the feed as stored JSON, or null. */
  readonly custom_icon: string | null;
  /** Days until its stories count as read: null inherits, 0 never. */
  readonly auto_mark_read_days: number | null;
  readonly created_at: string | null;
  readonly icon: string | null;
  readonly format: string | null;
  readonly site_url: string | null;
  readonly description: string | null;
  readonly language: string | null;
  readonly feed_updated_at: string | null;
  readonly update_minutes: number | null;
  readonly last_fetched_at: string | null;
  /** Every header element as stored JSON, or null before the first fetch. */
  readonly header: string | null;
}

/** How a feed's source is doing: its last fetch and recent output. */
export interface FeedStatistics {
  readonly last_fetched_at: string | null;
  readonly last_error: string | null;
  readonly fail_count: number;
  /** Minutes the feed asks to be left between fetches, when it says. */
  readonly update_minutes: number | null;
  /** People following the feed, and how many of them have it unmuted. */
  readonly subscribers: number;
  readonly active_subscribers: number;
  /** Stories kept, and those first seen in the last 30 days. */
  readonly story_count: number;
  readonly stories_last_month: number;
  /** Stories per edition day, newest first. */
  readonly stories_per_day: readonly {
    readonly date: string;
    readonly count: number;
  }[];
  /** Stories per month (`YYYY-MM`), newest first, and their mean. */
  readonly stories_per_month: readonly {
    readonly month: string;
    readonly count: number;
  }[];
  readonly average_stories_per_month: number;
  /** Stories by day of the week (0 = Sunday) and hour of the day (UTC). */
  readonly stories_per_weekday: Readonly<Record<string, number>>;
  readonly stories_per_hour: Readonly<Record<string, number>>;
  /** The latest fetches, newest first. */
  readonly fetch_history: readonly {
    readonly fetched_at: string | null;
    readonly ok: boolean;
    readonly message: string | null;
    readonly duration_ms: number | null;
  }[];
  /** When the source may be fetched again; null when it is due now. */
  readonly next_fetch_at: string | null;
  /** Stories whose full text has been kept. */
  readonly archive_count: number;
}

/** The parts of a feed a person can change; null clears the title or section. */
export interface FeedChanges {
  readonly title?: string | null;
  readonly muted?: boolean;
  /** When the mute runs out (SQLite UTC), or null to mute for good. */
  readonly muted_until?: string | null;
  readonly section_id?: number | null;
  /** Every section to file the feed in, the one it prints under first. */
  readonly section_ids?: readonly number[];
  readonly position?: number;
  /** A new address for the feed: follow another source in its place. */
  readonly url?: string;
  /** The icon as stored JSON, or null for the feed's own. */
  readonly custom_icon?: string | null;
  readonly auto_mark_read_days?: number | null;
}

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

/** A feed put forward for everyone. */
export type FeedRecommendation = typeof feedRecommendations.$inferSelect;

/** A feed row as the repository selects it, before its sections are listed. */
export type FeedRow = Omit<Feed, 'section_ids'> & {
  readonly extra_sections: string | null;
};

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

/** Where a feed is filed and when its stories count as read: the feed built from a selected row, whether it sits in some sections, and the days after which its stories are read. It keeps no state. */
export class FeedFiling {
  /** A selected feed row as a {@link Feed}: the print section, then the rest. */
  of({ extra_sections: extra, ...row }: FeedRow): Feed {
    const others = (extra ?? '')
      .split(',')
      .filter(Boolean)
      .map(Number)
      .filter((s) => s !== row.section_id)
      .toSorted((a, b) => a - b);
    return {
      ...row,
      section_ids:
        row.section_id === null ? others : [row.section_id, ...others],
    };
  }

  /** Whether the feed is filed in any of these sections. */
  filedIn(feed: Pick<Feed, 'section_ids'>, ids: ReadonlySet<number>): boolean {
    return feed.section_ids.some((s) => ids.has(s));
  }

  /**
   * After how many days the feed's stories count as read, or undefined for
   * never: its own setting, else that of the section it prints under or the
   * nearest one above it that has one, else the person's own (`person`). 0 at
   * any level means never.
   */
  autoMarkReadDays(
    feed: Pick<Feed, 'section_id' | 'section_ids' | 'auto_mark_read_days'>,
    all: readonly Section[],
    person = 0,
  ): number | undefined {
    if (feed.auto_mark_read_days !== null) {
      return feed.auto_mark_read_days || undefined;
    }
    const byId = new Map(all.map((s) => [s.id, s]));
    const find = (
      at: Section | undefined,
      seen: ReadonlySet<number>,
    ): number | undefined => {
      if (!at || seen.has(at.id)) {
        return person || undefined;
      }
      if (at.auto_mark_read_days !== null) {
        return at.auto_mark_read_days || undefined;
      }
      return find(
        at.parent_id === null ? undefined : byId.get(at.parent_id),
        new Set(seen).add(at.id),
      );
    };
    return find(
      feed.section_id === null ? undefined : byId.get(feed.section_id),
      new Set(),
    );
  }

  /** Drops leading and trailing dots; same as `.replaceAll(/^\.+|\.+$/g, '')`, in linear time. */
  trimDots(text: string | undefined): string | undefined {
    if (text === undefined) {
      return undefined;
    }
    const characters = Array.from(text, (character) => character);
    const start = characters.findIndex((character) => character !== '.');
    if (start === -1) {
      return '';
    }
    const last = characters.findLastIndex((character) => character !== '.');
    return text.slice(start, last + 1);
  }
}
