/**
 * @packageDocumentation
 *
 * The classifier module: how a feed's unread stories split into focus, neutral
 * and hidden under a person's training, as NewsBlur's per-feed counts do. The
 * module has one service and no repository. The verdict on one story is a port,
 * which `services.ts` satisfies with the render tiers' rule.
 *
 * @example
 * ```ts
 * import { verdict } from '@/domain/render/tiers';
 *
 * const classifier = new ClassifierService({ verdict });
 * const counts = classifier.feedVerdictCounts(stories, feed, training, prompted);
 * ```
 */

export type {
  ClassifierArticle,
  ClassifierCounts,
  ClassifierFeed,
  ClassifiableStory,
  Training,
} from '@/domain/modules/classifier/model';
export type { ClassifierPorts } from '@/domain/modules/classifier/ports';
export { ClassifierService } from '@/domain/modules/classifier/service';
