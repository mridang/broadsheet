/**
 * @packageDocumentation
 *
 * The feeds' sources: the fetched address that many people following the same
 * feed share. The module records what each fetch learned, so a failing feed backs
 * off, and what a feed said about itself. Its tables are `sources` and `fetch_history`, and the fetch
 * workflow decides when each due source is fetched.
 *
 * @example
 * ```ts
 * const sources = new SourcesService(new SourcesRepository(db));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { SourcesRepository } from '@/domain/modules/sources/repository';
export { SourcesService } from '@/domain/modules/sources/service';
export type { SourcesPorts } from '@/domain/modules/sources/ports';
export {
  FETCH_HISTORY_LIMIT,
  DUE_SLACK_MS,
  MAX_BACKOFF_MINUTES,
} from '@/domain/modules/sources/model';
export type {
  Source,
  DueSource,
  FetchOutcome,
} from '@/domain/modules/sources/model';
