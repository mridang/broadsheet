/**
 * @packageDocumentation
 *
 * The subscriptions module.
 *
 * @example
 * ```ts
 * const subscriptions = new SubscriptionsService(new SubscriptionsRepository(db));
 * ```
 */

export { SubscriptionsRepository } from '@/domain/modules/subscriptions/repository';
export { SubscriptionsService } from '@/domain/modules/subscriptions/service';
export type { SubscriptionsPorts } from '@/domain/modules/subscriptions/ports';
export type {
  FeedRecommendation,
  Section,
  SectionChanges,
} from '@/domain/modules/subscriptions/model';
export type {
  Feed,
  FeedStatistics,
  FeedChanges,
  FeedRow,
} from '@/domain/modules/subscriptions/model';
export { SectionTree, FeedFiling } from '@/domain/modules/subscriptions/model';
