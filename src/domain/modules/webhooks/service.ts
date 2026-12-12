/**
 * @packageDocumentation
 *
 * What the rest of the app asks of webhooks: adding a hook, removing one, listing
 * a person's hooks, and finding the hooks that want an event. The service stores
 * and finds hooks; it never sends a delivery and never makes the secret, which the
 * caller generates and passes in.
 */

import type { WebhooksRepository } from '@/domain/modules/webhooks/repository';
import type { Webhook, WebhookEvent } from '@/domain/modules/webhooks/model';

/** The webhooks of the app. */
export class WebhooksService {
  constructor(readonly store: WebhooksRepository) {}

  /** Add a webhook that is told about `events`, signed with `secret`. */
  async add(
    userId: number,
    url: string,
    events: readonly WebhookEvent[],
    secret: string,
  ): Promise<Webhook> {
    return this.store.addWebhook(userId, url, events, secret);
  }

  /** Remove one of the person's webhooks. True when they had it. */
  async remove(userId: number, id: number): Promise<boolean> {
    return this.store.removeWebhook(userId, id);
  }

  /** The person's webhooks, newest first. */
  async list(userId: number): Promise<Webhook[]> {
    return this.store.listWebhooks(userId);
  }

  /** The person's webhooks that want `event`. */
  async forEvent(userId: number, event: WebhookEvent): Promise<Webhook[]> {
    return this.store.webhooksFor(userId, event);
  }
}
