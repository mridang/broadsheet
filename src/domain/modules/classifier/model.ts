/**
 * @packageDocumentation
 *
 * What a feed's verdict counts are, and the structural copies of the training and
 * story shapes the verdict reads. A feed's unread stories split three ways under a
 * person's training: the ones they would focus on, the ones that stay neutral, and
 * the ones they have hidden. The three counts are what the feed list shows beside
 * each feed. The `Training` and `ClassifiableStory` shapes match the ones the
 * render tiers declare, so the real verdict accepts them without a cast.
 */

/** A feed's unread stories by verdict. */
export interface ClassifierCounts {
  /** Stories the person's training likes: they lead the paper. */
  readonly focus: number;
  /** Stories no training touches, so they keep their place by weight. */
  readonly neutral: number;
  /** Stories the person has disliked: they leave the paper. */
  readonly hidden: number;
}

/**
 * A trained like (1), dislike (-1) or super dislike (-2), everywhere or only in
 * one feed or one section. A classifier with `kind` `prompt` is matched by the AI
 * and carries its `id`.
 */
export interface Training {
  readonly kind: string;
  readonly value: string;
  readonly score: number;
  readonly scope_feed_id?: number | null;
  readonly scope_section_id?: number | null;
  /** The value is a regular expression (1 or true); title, author, text, url. */
  readonly is_regex?: number | boolean;
  /** The classifier's id, which `prompt` classifiers are matched by. */
  readonly id?: number;
}

/**
 * The parts of a story that training matches. `tags` is the feed's categories, as
 * a list or as the JSON array an article stores. `feed_id` and `section_id` are
 * the feed and section the story is printed under, when known.
 */
export interface ClassifiableStory {
  readonly title: string | null;
  readonly source: string | null;
  readonly author?: string | null;
  readonly tags?: string | readonly string[] | null;
  readonly summary?: string | null;
  readonly body_text?: string | null;
  readonly url?: string;
  readonly feed_id?: number;
  /** The section the story's feed is filed under, when known. */
  readonly section_id?: number | null;
  /** The `prompt` classifiers the AI found the story matches, by id. */
  readonly prompt_ids?: ReadonlySet<number>;
}

/** A stored article as the verdict counts it: its id and the parts training matches. */
export interface ClassifierArticle extends ClassifiableStory {
  readonly id: number;
}

/** The feed a story is printed under, as the verdict needs it. */
export interface ClassifierFeed {
  readonly id: number;
  readonly section_id: number | null;
}
