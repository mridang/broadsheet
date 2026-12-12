/**
 * @packageDocumentation
 *
 * What the rest of the app asks of WebSub subscriptions: whether a source
 * needs subscribing again, subscribing it at its hub, and answering a hub's
 * verification of intent. The subscription's columns are kept through the
 * repository; the hub is asked through the `fetcher` port.
 */

import { RENEW_BEFORE_MS } from '@/domain/modules/websub/model';
import { LEASE_SECONDS } from '@/domain/scraping/codec';
import type { WebsubPorts } from '@/domain/modules/websub/ports';
import type { WebsubRepository } from '@/domain/modules/websub/repository';
import type { WebSubLinks } from '@/domain/scraping/codec';
import type { Source } from '@/domain/shared/shapes';

/** A SQLite UTC datetime as a time. */
function timeOf(at: string): number {
  return Date.parse(`${at.replace(' ', 'T')}Z`);
}

/** A fresh secret for a hub to sign its pushes with. */
function nextSecret(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(24)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * The WebSub subscriptions of the feeds' sources: asking hubs to push them to
 * the site, renewing the leases before they run out, and answering the hubs'
 * verification of intent. A caller names the source and the links of its feed;
 * the service never sees a database, only the repository it is given.
 */
export class WebsubService {
  constructor(
    readonly store: WebsubRepository,
    readonly ports: WebsubPorts,
  ) {}

  /**
   * Where a hub pushes a source's new content: the site's own webhook for that
   * source, outside `/api`.
   *
   * @param sourceId - the source
   * @returns the absolute URL the hub calls
   */
  callbackUrl(sourceId: number): string {
    return `${this.ports.siteUrl}/webhooks/sources/${sourceId}`;
  }

  /**
   * Whether a source whose feed has these links should be subscribed at its hub
   * again: it names a hub, and the source is not subscribed to that hub for
   * that topic, or the hub never verified it, or the lease is nearly up.
   *
   * @param source - the source's subscription columns
   * @param links - the hub and topic the feed names
   * @param now - the current time in milliseconds
   * @returns true when a subscription should be asked for
   */
  needsSubscription(
    source: Pick<Source, 'websub_hub' | 'websub_topic' | 'websub_expires_at'>,
    links: WebSubLinks,
    now: number = Date.now(),
  ): boolean {
    if (!links.hub || !links.self) {
      return false;
    }
    return (
      source.websub_hub !== links.hub ||
      source.websub_topic !== links.self ||
      !source.websub_expires_at ||
      timeOf(source.websub_expires_at) - now < RENEW_BEFORE_MS
    );
  }

  /**
   * Ask the hub to push the feed's topic to the source's callback. The hub,
   * topic and a new secret are kept on the source first, so the hub's
   * verification and the pushes can be checked against them.
   *
   * @param sourceId - the source
   * @param links - the hub and the topic the feed names
   * @returns whether the hub accepted the request (a 2xx); it verifies the
   *   intent on its own, later
   */
  async subscribeToHub(
    sourceId: number,
    links: Required<WebSubLinks>,
  ): Promise<boolean> {
    const secret = nextSecret();
    await this.store.saveSubscription(sourceId, {
      hub: links.hub,
      topic: links.self,
      secret,
    });
    const response = await this.ports.fetcher(links.hub, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        'hub.mode': 'subscribe',
        'hub.topic': links.self,
        'hub.callback': this.callbackUrl(sourceId),
        'hub.secret': secret,
        'hub.lease_seconds': String(LEASE_SECONDS),
        'hub.verify': 'async',
      }),
      redirect: 'follow',
      signal: AbortSignal.timeout(15_000),
    });
    return response.ok;
  }

  /**
   * Answer a hub's verification of intent for a source: the challenge to echo
   * when the source wants what the hub says (a subscription to its topic, whose
   * lease is then kept, or an unsubscription from a topic it no longer
   * follows), else undefined. A `denied` notice forgets the subscription.
   *
   * @param sourceId - the source the hub is verifying
   * @param query - the hub's request parameters
   * @param now - the current time in milliseconds, to start the lease from
   * @returns the challenge to send back, or undefined to refuse
   */
  async verifyIntent(
    sourceId: number,
    query: URLSearchParams,
    now: number = Date.now(),
  ): Promise<string | undefined> {
    const source = await this.store.findSource(sourceId);
    if (!source) {
      return undefined;
    }
    const mode = query.get('hub.mode');
    const topic = query.get('hub.topic');
    const challenge = query.get('hub.challenge');
    const subscribed = !!topic && topic === source.websub_topic;
    if (mode === 'denied') {
      if (subscribed) {
        await this.store.forget(sourceId);
      }
      return undefined;
    }
    if (!challenge) {
      return undefined;
    }
    if (mode === 'unsubscribe') {
      return subscribed ? undefined : challenge;
    }
    if (mode !== 'subscribe' || !subscribed) {
      return undefined;
    }
    const lease = Number(query.get('hub.lease_seconds'));
    const seconds = Number.isFinite(lease) && lease > 0 ? lease : LEASE_SECONDS;
    await this.store.saveExpiry(sourceId, now + seconds * 1000);
    return challenge;
  }
}
