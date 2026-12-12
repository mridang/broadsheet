/**
 * @packageDocumentation
 *
 * What the websub module needs from outside itself. A hub is told to push to
 * the site's own webhook, so the module needs the site's address, and it asks
 * hubs over HTTP, so it needs a `fetch`. Both are handed in by `services.ts`
 * and the module asks no other subject for anything.
 */

/** The things the websub module asks of the rest of the app. */
export interface WebsubPorts {
  /** The site's address, as the brand constants give it: the callback is built on it. */
  readonly siteUrl: string;
  /** The request to a hub, made as `fetch` makes one. */
  readonly fetcher: (url: string, init: RequestInit) => Promise<Response>;
}
