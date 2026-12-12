/**
 * @packageDocumentation
 *
 * The `push_subscriptions` table: remembering a browser, forgetting one, and
 * listing a person's browsers. It reads and writes that table only.
 */

import { and, desc, eq } from 'drizzle-orm';
import { pushSubscriptions } from '@/domain/db/schema';
import type { Database } from '@/domain/db/client';
import type {
  PushSubscription,
  PushSubscriptionInput,
} from '@/domain/modules/push/model';

/** Reads and writes the browsers that asked to be told when the issue is ready. */
export class PushRepository {
  constructor(readonly db: Database) {}

  /**
   * Remember a browser for this person. An endpoint already known is moved to
   * them with its new keys; `created` says whether it is new.
   */
  async addPushSubscription(
    userId: number,
    input: PushSubscriptionInput,
  ): Promise<{ subscription: PushSubscription; created: boolean }> {
    const [before] = await this.db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, input.endpoint))
      .limit(1);
    const [row] = await this.db
      .insert(pushSubscriptions)
      .values({ user_id: userId, ...input })
      .onConflictDoUpdate({
        target: pushSubscriptions.endpoint,
        set: { user_id: userId, p256dh: input.p256dh, auth: input.auth },
      })
      .returning();
    return { subscription: row!, created: !before };
  }

  /** Forget one of the person's browsers. True when they had it. */
  async removePushSubscription(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.id, id),
          eq(pushSubscriptions.user_id, userId),
        ),
      )
      .returning({ id: pushSubscriptions.id });
    return removed.length > 0;
  }

  /** Forget a browser the push service says is gone. */
  async removePushEndpoint(endpoint: string): Promise<void> {
    await this.db
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint));
  }

  /** The person's browsers, newest first. */
  async pushSubscriptions(userId: number): Promise<PushSubscription[]> {
    return this.db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.user_id, userId))
      .orderBy(desc(pushSubscriptions.id));
  }
}
