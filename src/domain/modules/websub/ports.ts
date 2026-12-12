/**
 * @packageDocumentation
 *
 * What the websub module needs from outside itself. A hub is told to push to
 * the site's own webhook, so the module needs the site's address, and it asks
 * hubs over HTTP, so it needs a `fetch`. It keeps its subscription on the
 * source row, which the sources module owns, so it needs a store of those
 * columns from that module. Every port is handed in by `services.ts`, and the
 * module asks no other subject for anything else.
 */

import type {
  WebsubSource,
  WebsubSubscription,
} from '@/domain/modules/websub/model';

/** The things the websub module asks of the rest of the app. */
export interface WebsubPorts {
  /** The site's address, as the brand constants give it: the callback is built on it. */
  readonly siteUrl: string;
  /** The request to a hub, made as `fetch` makes one. */
  readonly fetcher: (url: string, init: RequestInit) => Promise<Response>;
}

/** The WebSub columns of a source row, kept by the sources module. */
export interface WebsubStore {
  /** The source's row when it exists, with the topic it follows at its hub. */
  websubSource(
    sourceId: number,
  ): Promise<Pick<WebsubSource, 'websub_topic'> | undefined>;
  /** Keep the hub, topic and secret a subscription was asked with. */
  saveWebsubSubscription(
    sourceId: number,
    subscription: WebsubSubscription,
  ): Promise<void>;
  /** Keep when a verified subscription's lease runs out, in milliseconds. */
  saveWebsubExpiry(sourceId: number, expiresAt: number): Promise<void>;
  /** Forget a source's subscription at its hub. */
  forgetWebsub(sourceId: number): Promise<void>;
}
