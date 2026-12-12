/**
 * @packageDocumentation
 *
 * What the answers module needs from outside itself. It needs nothing: checking
 * a question and choosing a model are pure, and the prompt and the model call
 * are made by other modules, so this module reads no table and asks no other
 * subject for anything.
 */

/** The things the answers module asks of the rest of the app: none. */
export type AnswersPorts = Readonly<Record<string, never>>;
