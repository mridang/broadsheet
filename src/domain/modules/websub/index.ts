/**
 * @packageDocumentation
 *
 * WebSub (PubSubHubbub), as NewsBlur's push feeds: a feed that names a hub is
 * subscribed to there, with a callback at `/webhooks/sources/{id}` and a
 * secret of its own, renewed before the hub's lease runs out; the hub's
 * verification of the intent is answered here. The pushes themselves are
 * taken as fetches in `domain/scraping`.
 *
 * @example
 * ```ts
 * const websub = new WebsubService(sources, {
 *   siteUrl: SITE_URL,
 *   fetcher: (url, init) => fetch(url, init),
 * });
 * await websub.subscribeToHub(sourceId, { hub, self });
 * const challenge = await websub.verifyIntent(sourceId, query);
 * ```
 */

export type { WebsubSubscription } from '@/domain/modules/websub/model';
export type { WebsubPorts, WebsubStore } from '@/domain/modules/websub/ports';
export { WebsubService } from '@/domain/modules/websub/service';
