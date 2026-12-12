/**
 * @packageDocumentation
 *
 * What the titles module needs from outside itself. It needs nothing: matching
 * works on the strings it is given, reads no table and asks no other subject
 * for anything, so the service is built with no arguments.
 */

/** The things the titles module asks of the rest of the app: none. */
export type TitlesPorts = Readonly<Record<string, never>>;
