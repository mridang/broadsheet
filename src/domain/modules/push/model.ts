/**
 * @packageDocumentation
 *
 * What a push subscription is. A browser hands the app an address and two keys
 * when a person asks to be told when the day's issue is ready, and the app keeps
 * them so it can send that notice. The endpoint is the browser's own address, so
 * one endpoint belongs to one person at a time.
 */

import type { pushSubscriptions } from '@/domain/db/schema';

/** A browser told when the day's issue is ready. */
export type PushSubscription = typeof pushSubscriptions.$inferSelect;

/** What a browser hands over to subscribe. */
export interface PushSubscriptionInput {
  /** The push service's address for this browser. */
  readonly endpoint: string;
  /** The browser's public key, which messages to it are encrypted with. */
  readonly p256dh: string;
  /** The shared secret that goes with the key. */
  readonly auth: string;
}
