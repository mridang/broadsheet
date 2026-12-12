/**
 * @packageDocumentation
 *
 * The story lists the read models hand out. Each one joins an article, which
 * the articles module owns, to something another module knows about (a save, a
 * trending count, whether a feed is followed), so the shapes live with the
 * workflows that build them rather than in either module.
 */

import type { ArticleSummary } from '@/domain/modules/articles';

/** A story a person kept: the article, their tags and when they saved it. */
export interface SavedStory {
  readonly article: ArticleSummary;
  readonly tags: readonly string[];
  readonly saved_at: string | null;
  /** The person's note on it, or null. */
  readonly notes?: string | null;
  /** Passages they marked. */
  readonly highlights?: readonly string[];
}

/**
 * An article with its trending count in the window: people who read or saved
 * it, or for `read_time` the seconds they spent.
 */
export interface TrendingArticle {
  readonly article: ArticleSummary;
  readonly count: number;
  /** Its place in the served list, for the cursor. */
  readonly position: number;
}

/** A story like another, from any source, and whether the person follows its source. */
export interface DiscoveredArticle {
  readonly article: ArticleSummary;
  readonly source_url: string;
  readonly followed: boolean;
}
