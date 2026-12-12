/**
 * @packageDocumentation
 *
 * What the tools module needs from outside itself. Each tool reads the person's
 * stories, and the stories are found by the reading read model and the reading
 * service, which this module must not import. So the tools name the reads they
 * make here, with the shapes they use, and the caller hands in the services that
 * satisfy them. Each result is returned to the model as text, so only the
 * members the tools read are named.
 */

import type {
  ArchiveSummary,
  Article,
  Passage,
  PassageQuery,
} from '@/domain/shared/shapes';

/** The reads the archive tools make, as the person they run for. */
export interface ToolsReads {
  /** The stories that best match a question, as passages, narrowed by `options`. */
  retrievePassages(
    userId: number,
    question: string,
    options?: PassageQuery,
  ): Promise<Passage[]>;
  /** The person's saved stories holding a word of `query` and, if given, `tag`. */
  savedPassages(
    userId: number,
    options: { query?: string; tag?: string; limit?: number },
  ): Promise<Passage[]>;
  /** The person's saves at a glance; only the recent saves are named here. */
  savedSummary(userId: number): Promise<{
    readonly recent: readonly {
      readonly id: number;
      readonly title: string | null;
    }[];
  }>;
  /** Shared stories, each with its sharer and comment, holding a word of `query`. */
  sharedPassages(options: {
    query?: string;
    limit?: number;
  }): Promise<Passage[]>;
  /** The stories the person opened in the last `days` days, newest first. */
  recentReadPassages(
    userId: number,
    days: number,
    limit: number,
  ): Promise<Passage[]>;
  /** One story the person can reach, or undefined. */
  reachableArticle(
    userId: number,
    id: number,
  ): Promise<
    | Pick<Article, 'id' | 'title' | 'summary' | 'body_text' | 'source'>
    | undefined
  >;
  /** How many feeds, stories, saves and reads the person has, and their top sources and tags. */
  archiveSummary(userId: number): Promise<ArchiveSummary>;
}

/** The writes the archive tools make. */
export interface ToolsAnnotations {
  /** The saver's note and highlights, or the sharer's comment, on one story. */
  saveAnnotation(
    userId: number,
    articleId: number,
  ): Promise<string | null | undefined>;
}

/** What the tools module is built from. */
export interface ToolsPorts {
  /** The reads, from the reading read model. */
  readonly reads: ToolsReads;
  /** The annotations, from the reading service. */
  readonly reading: ToolsAnnotations;
}
