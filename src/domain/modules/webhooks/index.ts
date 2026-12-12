/**
 * @packageDocumentation
 *
 * Webhooks: the addresses a person gives the app so that it sends them a signed
 * message when they save or like a story, or when a feed they follow has a new
 * story. The module keeps each hook with its events and secret, and finds the
 * hooks that want a given event. It delivers nothing itself.
 *
 * @example
 * ```ts
 * const hooks = new WebhooksService(new WebhooksRepository(db));
 * const hook = await hooks.add(userId, 'https://example.com/hook', ['save'], secret);
 * const wanting = await hooks.forEvent(userId, 'save');
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { WEBHOOK_EVENTS } from '@/domain/modules/webhooks/model';
export type { Webhook, WebhookEvent } from '@/domain/modules/webhooks/model';
export type { WebhooksPorts } from '@/domain/modules/webhooks/ports';
export { WebhooksRepository } from '@/domain/modules/webhooks/repository';
export { WebhooksService } from '@/domain/modules/webhooks/service';
