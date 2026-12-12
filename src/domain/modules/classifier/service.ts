/**
 * @packageDocumentation
 *
 * How a feed's unread stories split under the person's training, as NewsBlur's
 * per-feed counts do: focus (liked), neutral, and hidden (disliked). Each story's
 * verdict comes from the `verdict` port, so the same rule the paper uses decides
 * here. The service holds no state and reads no table, so one instance serves
 * every request.
 */

import type {
  ClassifierArticle,
  ClassifierCounts,
  ClassifierFeed,
  ClassifiableStory,
  Training,
} from '@/domain/modules/classifier/model';
import type { ClassifierPorts } from '@/domain/modules/classifier/ports';

/** Counts a feed's stories by the verdict the person's training gives each one. */
export class ClassifierService {
  constructor(readonly ports: ClassifierPorts) {}

  /**
   * Count `stories` as focus, neutral or hidden under `training`. A story the
   * training scores above zero is focus, one it scores below zero is hidden, and
   * every other story, including one no training matches, is neutral.
   *
   * @param stories - the stories to count
   * @param training - the person's classifiers, as the paper reads them
   * @returns how many stories fall in each verdict
   */
  countVerdicts(
    stories: readonly ClassifiableStory[],
    training: readonly Training[],
  ): ClassifierCounts {
    const scores = stories.map((story) => this.ports.verdict(story, training));
    return {
      focus: scores.filter((score) => score > 0).length,
      neutral: scores.filter((score) => score === 0).length,
      hidden: scores.filter((score) => score < 0).length,
    };
  }

  /**
   * Count a feed's stories by verdict, marking each one with the feed and
   * section it is printed under, and with any AI prompt that matched it, so a
   * matched prompt can decide the verdict on its own.
   *
   * @param stories - the feed's stories, as the reading read model returns them
   * @param feed - the feed the stories are printed under
   * @param training - the person's classifiers
   * @param prompted - for each story id, the ids of the prompt classifiers it matched
   * @returns how many stories fall in each verdict
   */
  feedVerdictCounts(
    stories: readonly ClassifierArticle[],
    feed: ClassifierFeed,
    training: readonly Training[],
    prompted: ReadonlyMap<number, ReadonlySet<number>>,
  ): ClassifierCounts {
    return this.countVerdicts(
      stories.map((story) => {
        const ids = prompted.get(story.id);
        return {
          ...story,
          feed_id: feed.id,
          section_id: feed.section_id,
          ...(ids ? { prompt_ids: ids } : {}),
        };
      }),
      training,
    );
  }
}
