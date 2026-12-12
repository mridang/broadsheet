/**
 * @packageDocumentation
 *
 * What a WebSub subscription keeps. A hub's subscription lasts for a lease;
 * the source keeps the hub it is subscribed at, the topic it follows there, a
 * secret the hub signs its pushes with, and the moment the lease runs out.
 * Only the hub, topic and secret are written when a subscription is asked for;
 * the lease's end is written once the hub verifies it.
 */

/** A lease this close to running out is renewed: a day. */
export const RENEW_BEFORE_MS = 24 * 60 * 60 * 1000;

/** What a source keeps of its subscription at a hub. */
export interface WebsubSubscription {
  /** The hub the source is subscribed at. */
  readonly hub: string;
  /** The topic the source follows at that hub: the feed's own address. */
  readonly topic: string;
  /** The secret the hub signs its pushes with, and the source checks them with. */
  readonly secret: string;
}
