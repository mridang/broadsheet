/**
 * @packageDocumentation
 *
 * The rules a person keeps to shape the paper: the searches they save, and the
 * classifiers they train with likes and dislikes. The module owns both shapes, so
 * callers import them from the barrel.
 */

import type { classifiers, savedSearches } from '@/domain/db/schema';

/** A search a person keeps, optionally limited to one feed. */
export type SavedSearch = typeof savedSearches.$inferSelect;

/** A like or dislike a person trained the paper with, as the classifiers table stores it. */
export type Classifier = typeof classifiers.$inferSelect;

/**
 * What a classifier matches on, how strongly it counts, and where it applies. A
 * score of 1 likes a story, -1 dislikes it and -2 super-dislikes it. With no scope
 * the classifier applies to every story.
 */
export interface ClassifierInput {
  /** The kind of value the classifier is trained on, as the classifiers table stores it. */
  readonly kind: string;
  /** The text, or the regular expression, the story is matched on. */
  readonly value: string;
  /** How strongly the match counts: 1 likes, -1 dislikes, -2 super-dislikes. */
  readonly score: number;
  /** Apply only to stories of this feed (the subscription id). */
  readonly scope_feed_id?: number;
  /** Apply only to stories in this section. */
  readonly scope_section_id?: number;
  /** The value is a regular expression. */
  readonly is_regex?: boolean;
}
