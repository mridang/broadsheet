/**
 * @packageDocumentation
 *
 * Small checks on parsed JSON, for values whose shape is not yet known.
 */

/** Whether a parsed body is a plain JSON object (not an array, not null). */
export function isObject(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A stored section id list, or none when it is not a JSON array of ids. */
export function idsOf(stored: string): number[] {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((n): n is number => Number.isInteger(n))
      : [];
  } catch {
    return [];
  }
}

/** A stored string list (tags, highlights), or none when it is not a JSON array of strings. */
export function tagsOf(stored: string): string[] {
  try {
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed)
      ? parsed.filter((t): t is string => typeof t === 'string')
      : [];
  } catch {
    return [];
  }
}
