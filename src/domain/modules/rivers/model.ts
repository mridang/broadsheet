/**
 * @packageDocumentation
 *
 * What a river is. A river is a story list a person pins to a column of their
 * front page. Its id names what it lists: `all` (every feed), `saves`, or
 * `feed:{id}`, `section:{id}`, `search:{id}` or `edition:{id}` for one of the
 * person's own. The shapes here say which columns exist, how many rivers a
 * person may pin, and how a river id reads once it is parsed.
 */

import type { rivers } from '@/domain/db/schema';

/** The columns a river can sit in. */
export const RIVER_SIDES = ['left', 'right'] as const;

/** A column of the front page. */
export type RiverSide = (typeof RIVER_SIDES)[number];

/** The most rivers a person may pin. */
export const MAX_RIVERS = 20;

/** A pinned river. */
export type River = Omit<typeof rivers.$inferSelect, 'side'> & {
  readonly side: RiverSide;
};

/** Where a river sits and what it lists. */
export interface RiverInput {
  readonly river_id: string;
  readonly side: RiverSide;
  readonly position: number;
}

/** Something a river can list, with the name it shows under. */
export interface RiverChoice {
  readonly river_id: string;
  readonly label: string;
}

/** The kinds of river that list one of the person's own things. */
export const RIVER_SOURCES = ['feed', 'section', 'search', 'edition'] as const;

/** One of {@link RIVER_SOURCES}. */
export type RiverSource = (typeof RIVER_SOURCES)[number];

/** What a river id names, once read: a kind of list, and the id of the thing it lists. */
export type RiverTarget =
  | { readonly kind: 'all' | 'saves' }
  | {
      readonly kind: RiverSource;
      readonly id: number;
    };

/** The shape of a river id that names one of the person's own things. */
export const PARSE_RIVER_ID_PATTERN =
  /^(feed|section|search|edition):([1-9]\d{0,14})$/u;
