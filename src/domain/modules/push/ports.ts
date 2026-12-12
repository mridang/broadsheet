/**
 * @packageDocumentation
 *
 * What the push module needs from outside itself. It needs nothing: a push
 * subscription is one row that belongs to one person, so the module reads and
 * writes its own table and asks no other subject for anything.
 */

/** The things the push module asks of the rest of the app: none. */
export type PushPorts = Readonly<Record<string, never>>;
