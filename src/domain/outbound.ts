/**
 * @packageDocumentation
 *
 * Data access for what leaves the paper on a person's behalf: the browsers
 * told when an issue is ready, the webhooks told when they save or like
 * something, and the tokens feed readers fetch `/feed.xml` with. Kept apart
 * from {@link Repository} so it grows without touching the reading side.
 */

import { and, desc, eq, inArray, or } from 'drizzle-orm';

import {
  articles,
  pushSubscriptions,
  sections,
  subscriptionSections,
  subscriptions,
  webhooks,
} from '@/domain/db/schema';
import { isMember } from '@/domain/members';
import {
  notMuted,
  sectionAndDescendants,
  summaryColumns,
} from '@/domain/shapes';
import type { ArticleSummary } from '@/domain/shapes';
import type { Database } from '@/domain/db/client';

/** A browser told when the day's issue is ready. */
export type PushSubscription = typeof pushSubscriptions.$inferSelect;

/** What a browser hands over to subscribe. */
export interface PushSubscriptionInput {
  readonly endpoint: string;
  readonly p256dh: string;
  readonly auth: string;
}

/**
 * What a webhook can be told about: a save, a like, or a new story in a feed
 * whose notifications include webhooks (what NewsBlur sends IFTTT).
 */
export const WEBHOOK_EVENTS = ['save', 'like', 'story'] as const;

/** One kind of webhook delivery. */
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

/** An address told about saves and likes, with the events it wants. */
export interface Webhook {
  readonly id: number;
  readonly user_id: number;
  readonly url: string;
  readonly events: readonly WebhookEvent[];
  readonly secret: string;
  readonly created_at: string | null;
}

/** The events stored for a hook, keeping only the ones we know. */
function eventsOf(stored: string): WebhookEvent[] {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((event2): event2 is WebhookEvent =>
          isMember(WEBHOOK_EVENTS, event2),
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

/** The most stories one feed or one edition lists. */
const FEED_LIMIT = 100;

/** Queries over the outbound tables. */
export class OutboundRepository {
  readonly #db: Database;

  constructor(db: Database) {
    this.#db = db;
  }

  /**
   * Remember a browser for this person. An endpoint already known is moved to
   * them with its new keys; `created` says whether it is new.
   */
  async addPushSubscription(
    userId: number,
    input: PushSubscriptionInput,
  ): Promise<{ subscription: PushSubscription; created: boolean }> {
    const [before] = await this.#db
      .select({ id: pushSubscriptions.id })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, input.endpoint))
      .limit(1);
    const [row] = await this.#db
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
    const removed = await this.#db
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
    await this.#db
      .delete(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint));
  }

  /** The person's browsers, newest first. */
  async pushSubscriptions(userId: number): Promise<PushSubscription[]> {
    return this.#db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.user_id, userId))
      .orderBy(desc(pushSubscriptions.id));
  }

  /** Add a webhook. */
  async addWebhook(
    userId: number,
    url: string,
    events: readonly WebhookEvent[],
    secret: string,
  ): Promise<Webhook> {
    const [row] = await this.#db
      .insert(webhooks)
      .values({ user_id: userId, url, events: JSON.stringify(events), secret })
      .returning();
    return webhookOf(row!);
  }

  /** Remove one of the person's webhooks. True when they had it. */
  async removeWebhook(userId: number, id: number): Promise<boolean> {
    const removed = await this.#db
      .delete(webhooks)
      .where(and(eq(webhooks.id, id), eq(webhooks.user_id, userId)))
      .returning({ id: webhooks.id });
    return removed.length > 0;
  }

  /** The person's webhooks, newest first. */
  async listWebhooks(userId: number): Promise<Webhook[]> {
    const rows = await this.#db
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

  /**
   * The stories of the person's newest edition from the feeds they have not
   * muted, only those filed under `sectionId` when given; best first.
   */
  async editionStories(
    userId: number,
    sectionId?: number,
  ): Promise<ArticleSummary[]> {
    const ids =
      sectionId === undefined
        ? undefined
        : [
            ...sectionAndDescendants(
              await this.#db
                .select()
                .from(sections)
                .where(eq(sections.user_id, userId)),
              sectionId,
            ),
          ];
    const followed = and(
      eq(subscriptions.user_id, userId),
      notMuted,
      ids === undefined
        ? undefined
        : or(
            inArray(subscriptions.section_id, ids),
            inArray(
              subscriptions.id,
              this.#db
                .select({ id: subscriptionSections.subscription_id })
                .from(subscriptionSections)
                .where(inArray(subscriptionSections.section_id, ids)),
            ),
          ),
    );
    const [newest] = await this.#db
      .select({ edition: articles.edition })
      .from(articles)
      .innerJoin(subscriptions, eq(articles.source_id, subscriptions.source_id))
      .where(followed)
      .orderBy(desc(articles.edition))
      .limit(1);
    if (!newest?.edition) {
      return [];
    }
    return this.#db
      .select(summaryColumns)
      .from(articles)
      .innerJoin(subscriptions, eq(articles.source_id, subscriptions.source_id))
      .where(and(followed, eq(articles.edition, newest.edition)))
      .orderBy(desc(articles.points), desc(articles.id))
      .limit(FEED_LIMIT);
  }

  /** The kept text of these stories, by id (stories with none are left out). */
  async bodies(ids: readonly number[]): Promise<Map<number, string>> {
    const chunks = await Promise.all(
      Array.from({ length: Math.ceil(ids.length / 90) }, async (_, chunk) =>
        this.#db
          .select({ id: articles.id, body: articles.body_text })
          .from(articles)
          .where(inArray(articles.id, ids.slice(chunk * 90, chunk * 90 + 90))),
      ),
    );
    const rows = chunks.flat();
    return new Map(
      rows.flatMap((r) => (r.body ? [[r.id, r.body] as const] : [])),
    );
  }
}
