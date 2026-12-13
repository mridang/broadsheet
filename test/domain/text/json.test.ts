import { describe, expect, it } from '@jest/globals';

import { safeJsonParse } from '@/domain/text/json';

const isA = (value: unknown): value is { a: number } =>
  typeof value === 'object' &&
  value !== null &&
  'a' in value &&
  typeof value.a === 'number';
const isNumber = (value: unknown): value is number => typeof value === 'number';
const isBoolean = (value: unknown): value is boolean =>
  typeof value === 'boolean';
const isNull = (value: unknown): value is null => value === null;
const isString = (value: unknown): value is string => typeof value === 'string';
const isNumbers = (value: unknown): value is number[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'number');
const anything = (value: unknown): value is unknown => value !== undefined;

describe('safeJsonParse', () => {
  it('parses valid JSON into an ok result', () => {
    const result = safeJsonParse('{"a":1}', isA);
    expect(result).toEqual({ ok: true, value: { a: 1 } });
  });

  it('parses JSON primitives', () => {
    expect(safeJsonParse('42', isNumber)).toEqual({ ok: true, value: 42 });
    expect(safeJsonParse('true', isBoolean)).toEqual({ ok: true, value: true });
    expect(safeJsonParse('null', isNull)).toEqual({ ok: true, value: null });
    expect(safeJsonParse('"hi"', isString)).toEqual({ ok: true, value: 'hi' });
  });

  it('parses arrays', () => {
    expect(safeJsonParse('[1,2,3]', isNumbers)).toEqual({
      ok: true,
      value: [1, 2, 3],
    });
  });

  it('returns ok:false with the parser message on invalid JSON', () => {
    const result = safeJsonParse('{not json}', anything);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(typeof result.error).toBe('string');
      expect(result.error.length).toBeGreaterThan(0);
    }
  });

  it('returns ok:false on an empty string', () => {
    const result = safeJsonParse('', anything);
    expect(result.ok).toBe(false);
  });

  it('returns ok:false when the parsed value does not have the expected shape', () => {
    const result = safeJsonParse('{"a":"1"}', isA);
    expect(result).toEqual({
      ok: false,
      error: 'the JSON does not have the expected shape',
    });
  });

  it('produces a discriminated result whose value is only present when ok', () => {
    const result = safeJsonParse('{"a":1}', isA);
    if (result.ok) {
      expect(result.value.a).toBe(1);
    } else {
      throw new Error('expected ok result');
    }
  });
});
