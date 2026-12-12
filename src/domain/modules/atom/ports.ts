/**
 * @packageDocumentation
 *
 * What the atom module needs from outside itself. It needs nothing: escaping
 * and writing a feed read only the values they are given, so the module asks
 * no other subject for anything and holds no state.
 */

/** The things the atom module asks of the rest of the app: none. */
export type AtomPorts = Readonly<Record<string, never>>;
