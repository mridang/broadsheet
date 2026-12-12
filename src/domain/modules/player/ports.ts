/**
 * @packageDocumentation
 *
 * What the player module needs from outside itself. It needs nothing: a player
 * is one row that belongs to one person, so the module reads and writes its own
 * table and asks no other subject for anything.
 */

/** The things the player module asks of the rest of the app: none. */
export type PlayerPorts = Readonly<Record<string, never>>;
