/**
 * @packageDocumentation
 *
 * What the shares module needs from outside itself. It needs nothing: a share
 * is one row that names a person and an article, so the module reads and
 * writes its own table and asks no other subject for anything. The caller
 * checks that the article is one the person may see before sharing it.
 */

/** The things the shares module asks of the rest of the app: none. */
export type SharesPorts = Readonly<Record<string, never>>;
