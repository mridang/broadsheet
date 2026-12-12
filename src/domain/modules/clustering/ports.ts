/**
 * @packageDocumentation
 *
 * What the clustering module needs from outside itself. Comparing titles
 * belongs to the titles module, which this module must not import, so the
 * comparison is handed in as {@link ClusteringTitles}: the titles service
 * satisfies it as it is. Embeddings and their index are not ports, because they
 * are Cloudflare bindings that only exist per request; the caller passes them to
 * the methods that need them.
 */

/**
 * The title comparisons clustering relies on. The titles module's service has
 * these methods with these meanings, so it satisfies this interface as it is.
 */
export interface ClusteringTitles {
  /** A title lowercased, hyphens and slashes as spaces, punctuation gone. */
  normaliseTitle(title: string | null): string;
  /** The words of a title that say what the story is about. */
  significantWords(
    title: string | null,
    feedTitle?: string | null,
  ): ReadonlySet<string>;
  /** Whether two word sets are close enough for a fuzzy title match. */
  fuzzyMatch(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean;
  /** Whether two word sets share enough to confirm an embedding match. */
  relatedMatch(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean;
}

/** What the clustering module is built from. */
export interface ClusteringPorts {
  /** The title comparisons, from the titles module. */
  readonly titles: ClusteringTitles;
  /**
   * The shortest normalised title an exact match counts for. It is the titles
   * module's `MIN_TITLE_LENGTH`, passed in so the two stay one number.
   */
  readonly minTitleLength: number;
}
