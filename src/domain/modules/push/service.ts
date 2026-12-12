/**
 * @packageDocumentation
 *
 * What the rest of the app asks of push subscriptions: remembering a browser that
 * asked to be told, forgetting one, and listing a person's browsers. Sending the
 * push belongs to the notification code, which reads the list from here, and the
 * service keeps the keys as given and never reads them.
 */

import type { PushRepository } from '@/domain/modules/push/repository';
import type {
  PushSubscription,
  PushSubscriptionInput,
} from '@/domain/modules/push/model';

/** The browsers that asked to be told when the day's issue is ready. */
export class PushService {
  constructor(readonly store: PushRepository) {}

  /**
   * Remember a browser for this person. An endpoint already known is moved to
   * them with its new keys; `created` says whether it is new.
   */
  async add(
    userId: number,
    input: PushSubscriptionInput,
  ): Promise<{ subscription: PushSubscription; created: boolean }> {
    return this.store.addPushSubscription(userId, input);
  }

  /** Forget one of the person's browsers. True when they had it. */
  async remove(userId: number, id: number): Promise<boolean> {
    return this.store.removePushSubscription(userId, id);
  }

  /** Forget a browser the push service says is gone. */
  async removeEndpoint(endpoint: string): Promise<void> {
    return this.store.removePushEndpoint(endpoint);
  }

  /** The person's browsers, newest first. */
  async list(userId: number): Promise<PushSubscription[]> {
    return this.store.pushSubscriptions(userId);
  }
}
