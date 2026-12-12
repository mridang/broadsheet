/**
 * @packageDocumentation
 *
 * What the health module needs from outside itself. It needs nothing: the
 * check looks only at this app's own state, so this file declares no
 * interface. A port is added here, and satisfied in `services.ts`, the first
 * time the check has to ask another subject for something.
 */

/** The things the health module asks of the rest of the app: none yet. */
export type HealthPorts = Readonly<Record<string, never>>;
