/**
 * @packageDocumentation
 *
 * What a webhook is. An address a person gives the app is sent a signed message
 * when something they chose happens: a save, a like, or a new story in a feed.
 * The secret signs each delivery, so the receiver can check that it came from
 * the app.
 */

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
  /** The key the deliveries to this hook are signed with. */
  readonly secret: string;
  readonly created_at: string | null;
}
