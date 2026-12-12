/**
 * @packageDocumentation
 *
 * What the tools module needs from outside itself. Each tool reads the person's
 * stories through the reads it is handed, and sets each story out through the
 * block writer it is handed. The stories are found by the reading read model
 * and rendered by the archive module, and this module imports neither, so the
 * caller passes in objects that satisfy the interfaces below. The row and
 * summary shapes are declared here as the tools read them, with the same fields
 * as the originals.
 */

/** A story as a tool shows it: the fields a story element and the saver's notes read. */
export interface ToolsPassage {
  /** The story's id, which the model cites as `[#id]`. */
  readonly id: number;
  /** The headline, or null when the feed gave none. */
  readonly title: string | null;
  /** The name or address of the story's source. */
  readonly source: string | null;
  /** The feed's summary of the story. */
  readonly summary: string | null;
  /** The start of the story's text. */
  readonly text: string;
  /** The day the story was published, or of its edition, as YYYY-MM-DD. */
  readonly date: string | null;
  /** What a person added: a saver's note and highlights, a sharer's comment. */
  readonly annotation?: string;
}

/** Narrows a passage search the tools make. */
export interface ToolsPassageQuery {
  /** Only stories from this day (YYYY-MM-DD) on. */
  readonly since?: string;
  /** Only stories up to this day (YYYY-MM-DD). */
  readonly until?: string;
  /** Only stories whose source name or address holds this text. */
  readonly source?: string;
  /** The most stories to return. */
  readonly limit?: number;
}

/** What a person's archive holds, as the archive summary tool returns it. */
export interface ToolsArchiveSummary {
  /** How many feeds the person follows. */
  readonly sources: number;
  /** How many stories the person's feeds hold. */
  readonly articles: number;
  /** How many stories the person saved. */
  readonly saves: number;
  /** How many stories the person opened. */
  readonly reads: number;
  /** The sources the person reads most, with their counts. */
  readonly top_sources: readonly {
    /** The source's name. */
    readonly source: string;
    /** How many of the person's reads it accounts for. */
    readonly count: number;
  }[];
  /** The tags the person uses most, with their counts. */
  readonly tags: readonly {
    /** The tag's text. */
    readonly tag: string;
    /** How many saves carry it. */
    readonly count: number;
  }[];
}

/** An article as the tools read it: the fields a story's full text is shown with. */
export interface ToolsArticle {
  /** The article's id. */
  readonly id: number;
  /** The headline, or null when there is none. */
  readonly title: string | null;
  /** The feed's summary, or null when there is none. */
  readonly summary: string | null;
  /** The article's text, or null when its page was not fetched. */
  readonly body_text: string | null;
  /** The name or address of the article's source, or null. */
  readonly source: string | null;
}

/** The reads the archive tools make, as the person they run for. */
export interface ToolsReads {
  /** The stories that best match a question, as passages, narrowed by `options`. */
  retrievePassages(
    userId: number,
    question: string,
    options?: ToolsPassageQuery,
  ): Promise<ToolsPassage[]>;
  /** The person's saved stories holding a word of `query` and, if given, `tag`. */
  savedPassages(
    userId: number,
    options: { query?: string; tag?: string; limit?: number },
  ): Promise<ToolsPassage[]>;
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
  }): Promise<ToolsPassage[]>;
  /** The stories the person opened in the last `days` days, newest first. */
  recentReadPassages(
    userId: number,
    days: number,
    limit: number,
  ): Promise<ToolsPassage[]>;
  /** One story the person can reach, or undefined. */
  reachableArticle(
    userId: number,
    id: number,
  ): Promise<ToolsArticle | undefined>;
  /** How many feeds, stories, saves and reads the person has, and their top sources and tags. */
  archiveSummary(userId: number): Promise<ToolsArchiveSummary>;
}

/** The writes the archive tools make. */
export interface ToolsAnnotations {
  /** The saver's note and highlights, or the sharer's comment, on one story. */
  saveAnnotation(
    userId: number,
    articleId: number,
  ): Promise<string | null | undefined>;
}

/**
 * Sets untrusted story text out for the model. The archive module's story
 * block writer satisfies it, so every story a tool shows is fenced the same way
 * as the stories in a prompt.
 */
export interface ToolsStoryBlocks {
  /** Sets `text` inside a story element carrying `attributes`, with any tag that could break out removed. */
  story(attributes: string, text: string): string;
  /** Sets one passage as a story element the model can cite by its id. */
  passage(passage: ToolsPassage): string;
}

/** What the tools module is built from. */
export interface ToolsPorts {
  /** The reads, from the reading read model. */
  readonly reads: ToolsReads;
  /** The annotations, from the reading service. */
  readonly reading: ToolsAnnotations;
  /** The story block writer, from the archive module. */
  readonly blocks: ToolsStoryBlocks;
}
