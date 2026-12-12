import { describe, expect, it } from '@jest/globals';

import {
  ANSWER_MODELS,
  AnswersService,
  HISTORY_TURNS,
  MAX_QUESTION_LENGTH,
  PRESET_QUESTIONS,
  THINKING_MODEL,
} from '@/domain/modules/answers';

const PARSE_ANSWER_REQUEST_PATTERN = /^question_id: one of/u;
const PARSE_ANSWER_REQUEST_PATTERN_2 = /^model: one of/u;
const PARSE_ANSWER_REQUEST_PATTERN_3 = /^history\[0\]/u;

const answers = new AnswersService();

describe('PRESET_QUESTIONS', () => {
  it('offers NewsBlur’s questions and the other side, each with its own id', () => {
    expect(PRESET_QUESTIONS.map((p) => p.id)).toEqual([
      'sentence',
      'bullets',
      'paragraph',
      'context',
      'people',
      'arguments',
      'other-side',
      'factcheck',
    ]);
  });

  it('finds a preset by id', () => {
    expect(answers.presetQuestion('people')?.label).toBe('Key people');
    expect(answers.presetQuestion('nope')).toBeUndefined();
  });
});

describe('parseAnswerRequest', () => {
  it('accepts a preset by id', () => {
    const input = answers.parseRequest({ question_id: 'bullets' });
    expect(input).toMatchObject({
      ok: true,
      value: { question: { kind: 'preset', preset: { id: 'bullets' } } },
    });
  });

  it('accepts the reader’s own question, trimmed, with its history', () => {
    expect(
      answers.parseRequest({
        question: ' why? ',
        history: [{ role: 'user', content: 'a' }],
      }),
    ).toEqual({
      ok: true,
      value: {
        question: { kind: 'custom', question: 'why?' },
        history: [{ role: 'user', content: 'a' }],
        model: 'fast',
        thinking: false,
      },
    });
  });

  it('accepts a model and thinking', () => {
    expect(
      answers.parseRequest({ question: 'q', model: 'large', thinking: true }),
    ).toMatchObject({ ok: true, value: { model: 'large', thinking: true } });
  });

  it.each([
    [{}, 'question_id or question: send exactly one.'],
    [
      { question: 'a', question_id: 'bullets' },
      'question_id or question: send exactly one.',
    ],
    [
      { question_id: 'nope' },
      expect.stringMatching(PARSE_ANSWER_REQUEST_PATTERN),
    ],
    [{ question: ' ' }, 'question: must not be blank.'],
    [{ question: 'a', extra: 1 }, 'extra: not a member of this request.'],
    [
      { question: 'a', model: 'gpt' },
      expect.stringMatching(PARSE_ANSWER_REQUEST_PATTERN_2),
    ],
    [{ question: 'a', thinking: 'yes' }, 'thinking: true or false.'],
    [
      { question: 'a', history: 'x' },
      `history: an array of at most ${HISTORY_TURNS} turns.`,
    ],
    [
      {
        question: 'a',
        history: Array.from({ length: HISTORY_TURNS + 1 }, () => ({
          role: 'user',
          content: 'x',
        })),
      },
      `history: an array of at most ${HISTORY_TURNS} turns.`,
    ],
    [
      { question: 'a', history: [{ role: 'system', content: 'x' }] },
      expect.stringMatching(PARSE_ANSWER_REQUEST_PATTERN_3),
    ],
  ])('refuses %j', (body, error) => {
    const input = answers.parseRequest(body);
    expect(input.ok).toBe(false);
    expect(input.ok ? [] : input.errors).toContainEqual(error);
  });
});

describe('parseQuestion', () => {
  it('reads the member it is told to', () => {
    expect(answers.parseQuestion({ content: 'hi' }, 'content')).toEqual({
      ok: true,
      value: 'hi',
    });
  });

  it.each([
    [{}, 'question: must be a string.'],
    [{ question: 3 }, 'question: must be a string.'],
    [{ question: '  ' }, 'question: must not be blank.'],
    [
      { question: 'x'.repeat(MAX_QUESTION_LENGTH + 1) },
      `question: at most ${MAX_QUESTION_LENGTH} characters.`,
    ],
    [{ question: 'a', extra: 1 }, 'extra: not a member of this request.'],
  ])('refuses %j', (body, error) => {
    expect(answers.parseQuestion(body, 'question')).toEqual({
      ok: false,
      errors: [error],
    });
  });
});

describe('modelFor and cacheKey', () => {
  it.each([
    [{ model: 'fast', thinking: false }, ANSWER_MODELS.fast, 'bullets'],
    [{ model: 'large', thinking: false }, ANSWER_MODELS.large, 'bullets:large'],
    [{ model: 'mistral', thinking: true }, THINKING_MODEL, 'bullets:thinking'],
  ] as const)('picks the model and cache key for %j', (pick, model, key) => {
    expect(answers.modelFor(pick)).toBe(model);
    expect(answers.cacheKey('bullets', pick)).toBe(key);
  });
});
