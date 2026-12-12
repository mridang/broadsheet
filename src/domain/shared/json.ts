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
