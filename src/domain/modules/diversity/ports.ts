/**
 * @packageDocumentation
 *
 * What the diversity module needs from outside itself. It needs nothing: a
 * list is spread out from the stories a caller hands in, so the module asks no
 * other subject for anything.
 */

/** The things the diversity module asks of the rest of the app: none. */
export type DiversityPorts = Readonly<Record<string, never>>;
