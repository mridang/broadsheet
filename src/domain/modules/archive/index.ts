/**
 * @packageDocumentation
 *
 * The prompts and the reading of a person's stories: the question about one
 * article, the archive conversation's opening, the ids an answer cites and the
 * starter questions.
 *
 * @example
 * ```ts
 * const archive = new ArchiveService();
 * const messages = archive.articlePrompt(article, 'What is it about?');
 * const cited = archive.citedIds(answer, new Set(shownIds));
 * ```
 */

export { ARTICLE_CONTEXT } from '@/domain/modules/archive/model';
export type { ArchivePorts } from '@/domain/modules/archive/ports';
export { ArchiveService } from '@/domain/modules/archive/service';
