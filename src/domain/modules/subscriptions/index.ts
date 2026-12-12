/**
 * @packageDocumentation
 *
 * Subscriptions: the feeds a person follows and the sections they file them
 * under. It keeps each subscription with its own title, mute, position and
 * icon, the nested sections, the feeds recommended to everyone, and the merge
 * of one source into another. It owns those tables and the section tree rules
 * (`SectionTree`, `FeedFiling`). The feed's own data (address, validators,
 * errors) belongs to the sources module.
 *
 * @example
 * ```ts
 * const subscriptions = new SubscriptionsService(new SubscriptionsRepository(db));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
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
