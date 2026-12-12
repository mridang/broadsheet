/**
 * @packageDocumentation
 *
 * Filters: what a person trained the paper with. It keeps their classifiers
 * (the likes and dislikes by author, tag, title or feed), their saved
 * searches, and the scores the AI prompts gave each story. It owns those
 * tables. Judging a story against the classifiers is the classifier module's
 * rule.
 *
 * @example
 * ```ts
 * const filters = new FiltersService(new FiltersRepository(db));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { FiltersRepository } from '@/domain/modules/filters/repository';
export { FiltersService } from '@/domain/modules/filters/service';
export type { FiltersPorts } from '@/domain/modules/filters/ports';
export type {
  SavedSearch,
  Classifier,
  ClassifierInput,
} from '@/domain/modules/filters/model';
