/**
 * @packageDocumentation
 *
 * The limit on one conversation turn: how many rounds of tool calls the model
 * may make before it must answer.
 */

/**
 * Most rounds of tool calls in one turn before the assistant must answer. The
 * last round offers no tools, so the model has to answer.
 */
export const MAX_TOOL_ROUNDS = 4;
