/**
 * @packageDocumentation
 *
 * Web Push subscriptions: the browsers a person asked to be told when the day's
 * issue is ready. The module remembers an endpoint and its keys per browser,
 * moves an endpoint to whoever subscribes it last, and forgets a browser when the
 * push service says it is gone. It sends nothing itself.
 *
 * @example
 * ```ts
 * const push = new PushService(new PushRepository(db));
 * const { subscription, created } = await push.add(userId, browser);
 * const browsers = await push.list(userId);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export type {
  PushSubscription,
  PushSubscriptionInput,
} from '@/domain/modules/push/model';
export type { PushPorts } from '@/domain/modules/push/ports';
export { PushRepository } from '@/domain/modules/push/repository';
export { PushService } from '@/domain/modules/push/service';
