/**
 * @packageDocumentation
 *
 * Throw-free JSON parsing. Upstream responses are untrusted, so callers
 * branch on a discriminated result instead of wrapping every parse in a
 * try/catch (which forces a mutable `let`). The caller passes a type guard
 * for the shape it expects, so the parsed text is checked before it is typed.
 */

/** Outcome of {@link safeJsonParse}. @public */
export type JsonParseResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: string };

/**
 * Parse `text` as JSON without throwing, and accept the result only when
 * `isExpected` confirms it.
 *
 * @param text - the text to parse
 * @param isExpected - a type guard for the shape the caller expects
 * @returns `{ ok: true, value }` when the text parses and matches the guard,
 * otherwise `{ ok: false, error }` with the parser's message or a shape message
 * @public
 */
export function safeJsonParse<T>(
  text: string,
  isExpected: (value: unknown) => value is T,
): JsonParseResult<T> {
  return parseValue(text, isExpected);
}

/**
 * Parses `text` and checks the result with `isExpected`. The parse is kept out of
 * {@link safeJsonParse} so the one `try` block sits where the error is caught.
 *
 * @param text - the text to parse
 * @param isExpected - the guard the parsed value must satisfy
 * @returns the parse outcome
 */
function parseValue<T>(
  text: string,
  isExpected: (value: unknown) => value is T,
): JsonParseResult<T> {
  try {
    const parsed: unknown = JSON.parse(text);
    return isExpected(parsed)
      ? { ok: true, value: parsed }
      : { ok: false, error: 'the JSON does not have the expected shape' };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
