/**
 * @packageDocumentation
 *
 * What the inference module needs from outside itself: nothing. The Workers AI
 * binding is passed to each call rather than held here, because it is read
 * from the request's environment and may be missing. The module reads no table
 * and asks no other subject for anything, so its ports type is empty.
 */

/** The things the inference module asks of the rest of the app: none. */
export type InferencePorts = Readonly<Record<string, never>>;
