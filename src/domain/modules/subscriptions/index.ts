/**
 * @packageDocumentation
 *
 * Subscriptions: the feeds a person follows. It keeps each subscription with its own
 * title, mute, position and icon, the filing of a feed under its sections, and the
 * merge of one source into another. It owns the subscription tables and the rule
 * that decides when a feed's stories count as read (`FeedFiling`). The sections a
 * feed is filed under belong to the headings module, and the feeds recommended to
 * everyone to the recommendations module. The feed's own data (address, validators,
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
  Feed,
  FeedStatistics,
  FeedChanges,
  FeedRow,
  SectionSetting,
} from '@/domain/modules/subscriptions/model';
export { FeedFiling } from '@/domain/modules/subscriptions/model';
