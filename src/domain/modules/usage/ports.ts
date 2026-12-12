/**
 * @packageDocumentation
 *
 * What the usage module needs from outside itself. It needs nothing: a day and
 * its limits are arithmetic, so the module reads no table and asks no other
 * subject for anything. The counting of questions asked lives with the module
 * that keeps them.
 */

/** The things the usage module asks of the rest of the app: none. */
export type UsagePorts = Readonly<Record<string, never>>;
