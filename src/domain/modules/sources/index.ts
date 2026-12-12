/**
 * @packageDocumentation
 *
 * The sources module.
 *
 * @example
 * ```ts
 * const sources = new SourcesService(new SourcesRepository(db));
 * ```
 */

export { SourcesRepository } from '@/domain/modules/sources/repository';
export { SourcesService } from '@/domain/modules/sources/service';
export type { SourcesPorts } from '@/domain/modules/sources/ports';
