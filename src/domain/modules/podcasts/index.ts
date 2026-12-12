/**
 * @packageDocumentation
 *
 * Podcast search: the podcasts an iTunes Search answer lists, each with the
 * feed a listener follows. It reads no table and makes no network call, so it
 * has no repository; the caller fetches the answer and hands the parsed body in.
 *
 * @example
 * ```ts
 * const podcasts = new PodcastsService();
 * const found = podcasts.podcastsFrom(await response.json());
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export type { Podcast } from '@/domain/modules/podcasts/model';
export type { PodcastsPorts } from '@/domain/modules/podcasts/ports';
export { PodcastsService } from '@/domain/modules/podcasts/service';
