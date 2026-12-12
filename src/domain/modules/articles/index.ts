/**
 * @packageDocumentation
 *
 * The articles module.
 *
 * @example
 * ```ts
 * const articles = new ArticlesService(new ArticlesRepository(db));
 * ```
 */

export { ArticlesRepository } from '@/domain/modules/articles/repository';
export { ArticlesService } from '@/domain/modules/articles/service';
export type { ArticlesPorts } from '@/domain/modules/articles/ports';
