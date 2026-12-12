/**
 * @packageDocumentation
 *
 * What the classifier module needs from outside itself. The verdict on one story,
 * the rule that decides whether a story is liked, disliked or neutral, lives with
 * the render tiers. The module asks for it through the constructor, so it reads no
 * other subject's code. `services.ts` supplies the real one.
 */

import type {
  ClassifiableStory,
  Training,
} from '@/domain/modules/classifier/model';

/** The things the classifier module asks of the rest of the app. */
export interface ClassifierPorts {
  /**
   * The verdict on one story under the person's training: 1 for a like, -1 for a
   * dislike, -2 for a super dislike and 0 for neutral. It must treat a story with
   * no matching training as neutral.
   */
  readonly verdict: (
    story: ClassifiableStory,
    training: readonly Training[],
  ) => number;
}
