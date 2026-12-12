/**
 * @packageDocumentation
 *
 * What an article is to the rest of the app: the row it is stored as, the summary a
 * list shows, the query that picks a page of them, and the small rules that read a
 * person's search and cut lists for SQL. The module owns these shapes, so callers
 * import them from the barrel and never from a shared leaf.
 */

import { getTableColumns } from 'drizzle-orm';
import { articles } from '@/domain/db/schema';

/** Matches each `author:` or `tag:` term of a search, quoted or bare, and each plain word. */
export const SEARCH_TERMS_PATTERN = /(author|tags?):(?:"([^"]*)"|(\S+))|\S+/giu;

/** Characters that LIKE treats as wildcards or escapes, so a search can match them literally. */
export const SEARCH_SOURCES_PATTERN = /[%_\\]/gu;

/** An article scraped from a source, with its body text. */
export type Article = typeof articles.$inferSelect;

/**
 * An article as a list shows it: every column except its body text, which is
 * large and only the reader needs.
 */
export type ArticleSummary = Omit<Article, 'body_text'>;

/**
 * Where a page of articles starts and how long it is. Every field but `limit`
 * narrows the page; leaving one out lifts that limit.
 */
export interface ArticleQuery {
  /** Words every article must contain; blank lists every article. */
  readonly q?: string;
  /** Only articles with a smaller id than this: the last one already shown. */
  readonly before?: number;
  /** Only articles from this feed (the person's subscription id). */
  readonly feed?: number;
  /** Only articles from any of these feeds (subscription ids). */
  readonly feeds?: readonly number[];
  /** Only articles whose address is on this host or one under it. */
  readonly domain?: string;
  /** Only articles from editions on or after this date (YYYY-MM-DD). */
  readonly from?: string;
  /** Only articles from editions on or before this date (YYYY-MM-DD). */
  readonly to?: string;
  /** Oldest first, with `before` then meaning "after this id". */
  readonly oldest?: boolean;
  /** Order by when each story was published rather than when it was stored. */
  readonly byDate?: boolean;
  /** The most articles the page may hold. */
  readonly limit: number;
}

/** How much of a person's archive there is, for the archive page and the API. */
export interface ArchiveStats {
  readonly articles: number;
  readonly editions: number;
  readonly oldest_edition: string | null;
  readonly newest_edition: string | null;
  readonly saved: number;
  readonly read: number;
  /** Articles per feed, by subscription id, most first. */
  readonly feeds: readonly {
    readonly feed_id: number;
    readonly title: string;
    readonly articles: number;
  }[];
}

/**
 * A person's search, split as NewsBlur does it: `author:` and `tag:` (or `tags:`)
 * terms, quoted for more than one word (`author:"Ada Lovelace"`), and the plain
 * words left over.
 */
export interface SearchTerms {
  /** The plain words, each of which every article must contain. */
  readonly words: readonly string[];
  /** The authors named by `author:` terms. */
  readonly authors: readonly string[];
  /** The tags named by `tag:` or `tags:` terms. */
  readonly tags: readonly string[];
}

/** Every column of an article but its body text: what a list selects. */
const { body_text: _bodyText, ...summaryColumns } = getTableColumns(articles);
export { summaryColumns };

/** Rows per IN list, below D1's limit of 100 bound parameters. */
export const IN_CHUNK = 90;

/**
 * Reads a person's search words and writes them as FTS5 queries, so the database
 * matches them as plain text. It keeps no state, so one instance serves every
 * caller.
 */
export class ArticleSearch {
  /**
   * Reads the `author:` and `tag:` terms out of a person's search.
   *
   * @param q - the search as the person typed it
   * @returns the words, authors and tags the search names
   */
  terms(q: string): SearchTerms {
    const terms = Array.from(
      q.matchAll(SEARCH_TERMS_PATTERN),
      ([token, field, quoted, bare]) => ({
        token,
        field,
        value: (quoted ?? bare ?? '').trim(),
      }),
    );
    const valued = terms.filter((term) => term.field && term.value);
    return {
      words: terms.filter((term) => !term.field).map((term) => term.token),
      authors: valued
        .filter((term) => term.field?.toLowerCase() === 'author')
        .map((term) => term.value),
      tags: valued
        .filter((term) => term.field?.toLowerCase() !== 'author')
        .map((term) => term.value),
    };
  }

  /**
   * A value as an FTS5 phrase. Its double quotes are doubled, so no FTS5 operator
   * inside the value is run.
   *
   * @param value - the text to quote
   * @returns the value wrapped in double quotes
   */
  phrase(value: string): string {
    return `"${value.replaceAll('"', '""')}"`;
  }

  /**
   * A person's search words as an FTS5 query: each word a quoted phrase, so the
   * operators and punctuation of FTS5 syntax are matched as text, never run.
   * Every word must appear, in any column; an `author:` term only in the author
   * and a `tag:` term only in the feed's tags (see {@link terms}). Empty when
   * there are no words.
   *
   * @param q - the search as the person typed it
   * @returns the FTS5 MATCH expression, or an empty string
   */
  ftsQuery(q: string): string {
    return this.ftsMatch(this.terms(q));
  }

  /**
   * {@link ftsQuery} for terms already read, leaving out the `tags` when told to.
   *
   * @param terms - the words, authors and tags to match
   * @param withTags - whether `tag:` terms take part; true by default
   * @returns the FTS5 MATCH expression, or an empty string
   */
  ftsMatch({ words, authors, tags }: SearchTerms, withTags = true): string {
    return [
      ...words.map((w) => this.phrase(w)),
      ...authors.map((a) => `author : ${this.phrase(a)}`),
      ...(withTags ? tags.map((t) => `tags : ${this.phrase(t)}`) : []),
    ].join(' ');
  }
}

/**
 * Cuts a list into runs small enough for one SQL statement. It keeps no state, so
 * one instance serves every caller.
 */
export class ArticleChunks {
  /**
   * Cuts `list` into consecutive runs of at most `size` items, in order.
   *
   * @param list - the items to cut
   * @param size - the most items one run may hold
   * @returns the runs, the last one possibly shorter than `size`
   */
  cut<T>(list: readonly T[], size: number): T[][] {
    return Array.from({ length: Math.ceil(list.length / size) }, (_, index) =>
      list.slice(index * size, (index + 1) * size),
    );
  }
}
