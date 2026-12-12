/**
 * @packageDocumentation
 *
 * What the sources module needs from outside itself. It needs nothing yet: it reads
 * and writes only its own tables, so this file declares no interface. A port
 * is added here, and satisfied in `services.ts`, the first time the module has
 * to ask another subject for something.
 */

/** The things the sources module asks of the rest of the app: none yet. */
export type SourcesPorts = Readonly<Record<string, never>>;
