/**
 * @packageDocumentation
 *
 * What the headings module needs from outside itself. It needs nothing: it reads and
 * writes only its own table, so this file declares no interface. A port is added
 * here, and satisfied in `services.ts`, only when the module must ask another
 * subject for something.
 */

/** The things the headings module asks of the rest of the app: none. */
export type HeadingsPorts = Readonly<Record<string, never>>;
