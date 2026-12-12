/**
 * @packageDocumentation
 *
 * What the topics module needs from outside itself. It needs nothing: the
 * topics are fixed data in this module, so it asks no other subject for
 * anything.
 */

/** The things the topics module asks of the rest of the app: none. */
export type TopicsPorts = Readonly<Record<string, never>>;
