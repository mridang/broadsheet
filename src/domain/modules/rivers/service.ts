/**
 * @packageDocumentation
 *
 * What the rest of the app asks of pinned rivers: reading a river id, and
 * pinning, moving and removing the rivers a person has on their front page.
 * Deciding what a river lists belongs to the workflows, because that takes the
 * person's feeds and searches; this service keeps only the pins.
 */

import {
  PARSE_RIVER_ID_PATTERN,
  RIVER_SOURCES,
} from '@/domain/modules/rivers/model';
import type { RiversRepository } from '@/domain/modules/rivers/repository';
import type {
  River,
  RiverInput,
  RiverTarget,
} from '@/domain/modules/rivers/model';

/** The rivers a person pins to the front page. */
export class RiversService {
  constructor(readonly store: RiversRepository) {}

  /**
   * Read a river id, or undefined when it names nothing a river can list.
   * `all` and `saves` read as themselves; the others must be a kind and a
   * positive id of up to fifteen digits.
   */
  parseRiverId(riverId: string): RiverTarget | undefined {
    if (riverId === 'all' || riverId === 'saves') {
      return { kind: riverId };
    }
    const match = PARSE_RIVER_ID_PATTERN.exec(riverId);
    const kind = RIVER_SOURCES.find((source) => source === match?.[1]);
    return match && kind ? { kind, id: Number(match[2]) } : undefined;
  }

  /** The person's rivers: the left column, then the right, each in order. */
  async list(userId: number): Promise<River[]> {
    return this.store.list(userId);
  }

  /**
   * Pin a river at a place, or change what the river already there lists.
   * `created` says whether the place was empty.
   */
  async place(
    userId: number,
    input: RiverInput,
  ): Promise<{ readonly river: River; readonly created: boolean }> {
    return this.store.place(userId, input);
  }

  /** Replace all of the person's rivers with these, in one go. */
  async replace(userId: number, list: readonly RiverInput[]): Promise<River[]> {
    return this.store.replace(userId, list);
  }

  /** Remove one of the person's rivers and close the gap it leaves. True when they had it. */
  async remove(userId: number, id: number): Promise<boolean> {
    return this.store.remove(userId, id);
  }
}
