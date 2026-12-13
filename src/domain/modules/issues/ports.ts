/**
 * @packageDocumentation
 *
 * What the issues module needs from outside itself. It needs nothing: it reads and
 * writes only its own table, so this file declares no interface. A port is added
 * here, and satisfied in `services.ts`, only when the module must ask another
 * subject for something.
 */

/** The things the issues module asks of the rest of the app: none. */
export type IssuesPorts = Readonly<Record<string, never>>;
