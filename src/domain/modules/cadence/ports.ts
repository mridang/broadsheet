/**
 * @packageDocumentation
 *
 * What the cadence module needs from outside itself. It needs nothing: the
 * rules are arithmetic on a moment in time, so the module reads no table and
 * asks no other subject for anything.
 */

/** The things the cadence module asks of the rest of the app: none. */
export type CadencePorts = Readonly<Record<string, never>>;
