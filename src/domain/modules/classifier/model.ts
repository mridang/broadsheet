/**
 * @packageDocumentation
 *
 * What a feed's verdict counts are. A feed's unread stories split three ways
 * under a person's training: the ones they would focus on, the ones that stay
 * neutral, and the ones they have hidden. The three counts are what the feed
 * list shows beside each feed, so a person can see at a glance how much is
 * worth reading before they open it.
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
