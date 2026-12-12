/**
 * @packageDocumentation
 *
 * What the rules module needs from outside itself. It needs nothing: matching
 * is a pure check over the rule and the story it is handed, so the module
 * reads no table and asks no other subject for anything.
 */

/** The things the rules module asks of the rest of the app: none. */
export type RulesPorts = Readonly<Record<string, never>>;
