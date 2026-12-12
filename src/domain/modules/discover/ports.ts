/**
 * @packageDocumentation
 *
 * What the discover module needs from outside itself. It needs nothing: every
 * answer is worked out from the address or the search it is given, so the
 * module reads no table and asks no other subject for anything.
 */

/** The things the discover module asks of the rest of the app: none. */
export type DiscoverPorts = Readonly<Record<string, never>>;
