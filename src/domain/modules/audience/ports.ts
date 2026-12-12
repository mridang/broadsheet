/**
 * @packageDocumentation
 *
 * What the audience module needs from outside itself. It needs nothing: the
 * decisions are pure checks over the values they are handed, so the module
 * reads no table and asks no other subject for anything.
 */

/** The things the audience module asks of the rest of the app: none. */
export type AudiencePorts = Readonly<Record<string, never>>;
