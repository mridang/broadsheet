/**
 * @packageDocumentation
 *
 * What the inference module needs from outside itself. The Workers AI binding
 * is the one thing it asks for, and it is not held here: the caller passes the
 * binding to each call, because it is read from the request's environment and
 * may be missing, and tests pass a fake in the same place. The module never
 * imports another subject, so the binding's type is the only thing it names.
 */

export type { AnswerModel } from '@/domain/shared/shapes';

/** The things the inference module asks of the rest of the app: none. */
export type InferencePorts = Readonly<Record<string, never>>;
