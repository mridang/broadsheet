/**
 * @packageDocumentation
 *
 * What the classifier module needs from outside itself. It needs nothing: the
 * counting is pure arithmetic over the stories and training it is handed, so it
 * reads no table and asks no other subject for anything.
 */

/** The things the classifier module asks of the rest of the app: none. */
export type ClassifierPorts = Readonly<Record<string, never>>;
