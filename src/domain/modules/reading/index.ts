/**
 * @packageDocumentation
 *
 * The reading module.
 *
 * @example
 * ```ts
 * const reading = new ReadingService(new ReadingRepository(db));
 * ```
 */

export { ReadingRepository } from '@/domain/modules/reading/repository';
export { ReadingService } from '@/domain/modules/reading/service';
export type { ReadingPorts } from '@/domain/modules/reading/ports';
