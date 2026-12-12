/**
 * @packageDocumentation
 *
 * What the podcasts module needs from outside itself. It needs nothing: it
 * reads an answer the caller already fetched and returns the podcasts in it,
 * so it reads no table and asks no other subject for anything.
 */

/** The things the podcasts module asks of the rest of the app: none. */
export type PodcastsPorts = Readonly<Record<string, never>>;
