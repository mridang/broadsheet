/**
 * @packageDocumentation
 *
 * The prompts and the reading of a person's stories: the question about one
 * article, the archive conversation's opening, the ids an answer cites and the
 * starter questions. The archive also owns how a story is written into a prompt,
 * so every story the model reads, including the ones the assistant's tools show,
 * is fenced the same way.
 *
 * @example
 * ```ts
 * const archive = new ArchiveService();
 * const messages = archive.articlePrompt(article, 'What is it about?');
 * const cited = archive.citedIds(answer, new Set(shownIds));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { ARTICLE_CONTEXT } from '@/domain/modules/archive/model';
export type {
  ArchiveArticle,
  ArchivePorts,
  ArchivePromptMessage,
  ArchiveTurn,
} from '@/domain/modules/archive/ports';
export { ArchiveService } from '@/domain/modules/archive/service';
export {
  ANY_WORD_QUERY_PATTERN,
  DATA_ONLY,
  HISTORY_TURNS,
  PASSAGE_LENGTH,
  STOPWORDS,
} from '@/domain/modules/archive/model';
export type {
  Passage,
  PassageQuery,
  ArchiveSummary,
  SavedSummary,
} from '@/domain/modules/archive/model';
export { ArchiveSearch, StoryBlocks } from '@/domain/modules/archive/model';
