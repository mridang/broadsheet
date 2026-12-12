/**
 * @packageDocumentation
 *
 * The limit on one conversation turn: how many rounds of tool calls the model
 * may make before it must answer. It also holds a copy of the model the
 * assistant runs on; the inference module owns the original, and the tests
 * assert the two are equal.
 */

/**
 * Most rounds of tool calls in one turn before the assistant must answer. The
 * last round offers no tools, so the model has to answer.
 */
export const MAX_TOOL_ROUNDS = 4;

/** Copy of the inference module's `ASSISTANT_MODEL`, the model the assistant runs on. */
export const ASSISTANT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
