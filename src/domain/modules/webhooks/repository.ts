/**
 * @packageDocumentation
 *
 * The `webhooks` table: adding a hook, removing one, listing a person's hooks,
 * and finding the hooks that want a given event. It reads and writes that table
 * only.
 */

import { and, desc, eq } from 'drizzle-orm';
import { webhooks } from '@/domain/db/schema';
import { WEBHOOK_EVENTS } from '@/domain/modules/webhooks/model';
import type { Database } from '@/domain/db/client';
import type { Webhook, WebhookEvent } from '@/domain/modules/webhooks/model';

/** The events stored for a hook, keeping only the ones we know. */
function eventsOf(stored: string): WebhookEvent[] {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((event): event is WebhookEvent =>
          (WEBHOOK_EVENTS as readonly unknown[]).includes(event),
        )
      : [];
  } catch {
    return [];
  }
}

/** A stored hook row as a {@link Webhook}. */
function webhookOf(row: typeof webhooks.$inferSelect): Webhook {
  return { ...row, events: eventsOf(row.events) };
}

/** Reads and writes the webhooks of the people who use the paper. */
export class WebhooksRepository {
  constructor(readonly db: Database) {}

  /** Add a webhook. */
  async addWebhook(
    userId: number,
    url: string,
    events: readonly WebhookEvent[],
    secret: string,
  ): Promise<Webhook> {
    const [row] = await this.db
      .insert(webhooks)
      .values({ user_id: userId, url, events: JSON.stringify(events), secret })
      .returning();
    return webhookOf(row!);
  }

  /** Remove one of the person's webhooks. True when they had it. */
  async removeWebhook(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(webhooks)
      .where(and(eq(webhooks.id, id), eq(webhooks.user_id, userId)))
      .returning({ id: webhooks.id });
    return removed.length > 0;
  }

  /** The person's webhooks, newest first. */
  async listWebhooks(userId: number): Promise<Webhook[]> {
    const rows = await this.db
      .select()
      .from(webhooks)
      .where(eq(webhooks.user_id, userId))
      .orderBy(desc(webhooks.id));
    return rows.map((row) => webhookOf(row));
  }

  /** The person's webhooks that want `event`. */
  async webhooksFor(userId: number, event: WebhookEvent): Promise<Webhook[]> {
    const hooks = await this.listWebhooks(userId);
    return hooks.filter((h) => h.events.includes(event));
  }
}
