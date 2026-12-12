/**
 * @packageDocumentation
 *
 * Counting one of a person's feeds by verdict, as NewsBlur's per-feed counts
 * do. The feed's unread stories come from the reading read model, the person's
 * training and AI prompt matches from the filters module, and the counting
 * itself from the classifier module. The workflow changes no state and holds no
 * rules of its own: it only lines the three services up.
 */

import type {
  ClassifierCounts,
  ClassifierService,
} from '@/domain/modules/classifier';
import type { FiltersService } from '@/domain/modules/filters';
import type { ReadingReadModel } from '@/domain/workflows/read-models/reading';
import type { Feed } from '@/domain/modules/subscriptions';

/** Counts a person's unread stories in one feed by focus, neutral and hidden. */
export class CountFeedVerdicts {
  /**
   * @param reads - the reading read model, which lists a source's unread stories
   * @param filters - the filters service, which holds the person's training
   * @param classifier - the classifier service, which does the counting
   */
  constructor(
    readonly reads: ReadingReadModel,
    readonly filters: FiltersService,
    readonly classifier: ClassifierService,
  ) {}

  /**
   * The person's unread stories in one of their feeds, by verdict. The three
   * reads run together, so the count costs one round of queries, not three in
   * a row.
   *
   * @param userId - the person whose training and reads count
   * @param feed - the feed to count, with the source its stories come from
   * @returns how many unread stories are focus, neutral and hidden
   */
  async count(
    userId: number,
    feed: Pick<Feed, 'id' | 'source_id' | 'section_id'>,
  ): Promise<ClassifierCounts> {
    const [stories, training, prompted] = await Promise.all([
      this.reads.unreadSourceArticles(userId, feed.source_id),
      this.filters.listClassifiers(userId),
      this.filters.promptMatches(userId),
    ]);
    return this.classifier.feedVerdictCounts(stories, feed, training, prompted);
  }
}
