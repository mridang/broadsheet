/**
 * @packageDocumentation
 *
 * What the preferences module needs from outside itself. It needs nothing yet: it reads
 * and writes only its own tables, so this file declares no interface. A port
 * is added here, and satisfied in `services.ts`, the first time the module has
 * to ask another subject for something.
 */

/** The things the preferences module asks of the rest of the app: none yet. */
export type PreferencesPorts = Readonly<Record<string, never>>;
