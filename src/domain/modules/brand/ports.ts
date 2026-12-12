/**
 * @packageDocumentation
 *
 * What the brand module needs from outside itself. It needs nothing: the site's
 * facts are constants and its structured data is built from them alone.
 */

/** The things the brand module asks of the rest of the app: none. */
export type BrandPorts = Readonly<Record<string, never>>;
