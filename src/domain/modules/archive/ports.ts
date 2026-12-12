/**
 * @packageDocumentation
 *
 * What the archive module needs from outside itself. It needs nothing: the
 * prompts and the cited ids are built from values the caller already holds, so
 * the module reads no table and asks no other subject for anything.
 */

/** The things the archive module asks of the rest of the app: none. */
export type ArchivePorts = Readonly<Record<string, never>>;
