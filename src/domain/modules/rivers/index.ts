/**
 * @packageDocumentation
 *
 * Dashboard rivers, as NewsBlur has them: story lists a person pins to the left
 * or right column of their front page, in order. The module keeps the pins and
 * reads river ids; the stories each river lists come from the workflows, which
 * read the feeds, searches and editions the river names.
 *
 * @example
 * ```ts
 * const rivers = new RiversService(new RiversRepository(db));
 * const target = rivers.parseRiverId('feed:3');
 * const { river } = await rivers.place(userId, {
 *   river_id: 'all',
 *   side: 'left',
 *   position: 0,
 * });
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  MAX_RIVERS,
  PARSE_RIVER_ID_PATTERN,
  RIVER_SIDES,
  RIVER_SOURCES,
} from '@/domain/modules/rivers/model';
export type {
  River,
  RiverChoice,
  RiverInput,
  RiverSide,
  RiverSource,
  RiverTarget,
} from '@/domain/modules/rivers/model';
export type { RiversPorts } from '@/domain/modules/rivers/ports';
export { RiversRepository } from '@/domain/modules/rivers/repository';
export { RiversService } from '@/domain/modules/rivers/service';
