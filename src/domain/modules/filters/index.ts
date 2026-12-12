/**
 * @packageDocumentation
 *
 * The filters module.
 *
 * @example
 * ```ts
 * const filters = new FiltersService(new FiltersRepository(db));
 * ```
 */

export { FiltersRepository } from '@/domain/modules/filters/repository';
export { FiltersService } from '@/domain/modules/filters/service';
export type { FiltersPorts } from '@/domain/modules/filters/ports';
export type {
  SavedSearch,
  Classifier,
  ClassifierInput,
} from '@/domain/modules/filters/model';
