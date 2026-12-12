/**
 * @packageDocumentation
 *
 * What the editions module needs from outside itself. It needs nothing: every query
 * it runs reads and writes only its own tables, and it calls no other subject's
 * service, so this file declares no interface. A port is added here, and
 * satisfied in `services.ts`, only when the module must ask another subject for
 * something.
 */

/** The things the editions module asks of the rest of the app: none. */
export type EditionsPorts = Readonly<Record<string, never>>;
