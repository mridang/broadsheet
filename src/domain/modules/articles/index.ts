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
export {
  SEARCH_TERMS_PATTERN,
  SEARCH_SOURCES_PATTERN,
  IN_CHUNK,
  summaryColumns,
} from '@/domain/modules/articles/model';
export type {
  Article,
  ArticleSummary,
  ArticleQuery,
  ArchiveStats,
  SearchTerms,
} from '@/domain/modules/articles/model';
export { ArticleSearch, ArticleChunks } from '@/domain/modules/articles/model';
