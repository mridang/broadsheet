/**
 * @packageDocumentation
 *
 * What the rivers module needs from outside itself. It needs nothing: a river is
 * one row that belongs to one person, so the module reads and writes its own
 * table and asks no other subject for anything. What a river lists is worked out
 * by the workflows that use it.
 */

/** The things the rivers module asks of the rest of the app: none. */
export type RiversPorts = Readonly<Record<string, never>>;
