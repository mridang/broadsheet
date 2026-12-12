/**
 * @packageDocumentation
 *
 * What the trending module needs from outside itself. It needs nothing: the
 * ranking is pure arithmetic over the activity a caller hands in, so the
 * module asks no other subject for anything.
 */

/** The things the trending module asks of the rest of the app: none. */
export type TrendingPorts = Readonly<Record<string, never>>;
