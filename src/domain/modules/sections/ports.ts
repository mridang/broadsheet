/**
 * @packageDocumentation
 *
 * What the sections module needs from outside itself. It needs nothing: a
 * section is a name and a rule, so the module reads no table and asks no other
 * subject for anything.
 */

/** The things the sections module asks of the rest of the app: none. */
export type SectionsPorts = Readonly<Record<string, never>>;
