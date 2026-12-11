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
