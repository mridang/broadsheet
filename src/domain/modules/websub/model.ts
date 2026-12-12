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

/**
 * The lease asked of a hub, in seconds: ten days, as NewsBlur asks. A copy of
 * `LEASE_SECONDS` in the scraping codec, which this module may not import; the
 * websub test asserts that the two stay equal.
 */
export const LEASE_SECONDS = 10 * 24 * 60 * 60;

/** Where a feed says its hub is, and the topic it is known by there. */
export interface WebsubLinks {
  /** The hub the feed names, when it names one. */
  readonly hub?: string;
  /** The feed's own address, as the topic it is known by at the hub. */
  readonly self?: string;
}

/**
 * The columns of a source this module reads: its subscription at a hub. It is a
 * structural subset of the source row, so a full row satisfies it.
 */
export interface WebsubSource {
  readonly websub_hub: string | null;
  readonly websub_topic: string | null;
  readonly websub_expires_at: string | null;
}

/** What a source keeps of its subscription at a hub. */
export interface WebsubSubscription {
  /** The hub the source is subscribed at. */
  readonly hub: string;
  /** The topic the source follows at that hub: the feed's own address. */
  readonly topic: string;
  /** The secret the hub signs its pushes with, and the source checks them with. */
  readonly secret: string;
}
