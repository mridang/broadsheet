/**
 * @packageDocumentation
 *
 * Articles: the stories scraped from sources, kept once and read back by id,
 * edition, source or search. This module owns the `articles` and `clusters`
 * tables, the cluster bookkeeping that marks the same story told by several
 * sources, and the search vocabulary (`ArticleSearch`, which writes a person's
 * words as FTS5 queries). Joining articles to a person's reads or saves is not
 * done here: those joins live in the read-model workflows.
 *
 * @example
 * ```ts
 * const articles = new ArticlesService(new ArticlesRepository(db));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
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
