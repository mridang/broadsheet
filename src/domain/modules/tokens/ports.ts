/**
 * @packageDocumentation
 *
 * What the tokens module needs from outside itself. It needs nothing: a token
 * is one row that belongs to one person, so the module reads and writes its own
 * table and asks no other subject for anything.
 */

/** The things the tokens module asks of the rest of the app: none. */
export type TokensPorts = Readonly<Record<string, never>>;
