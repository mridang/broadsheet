/**
 * @packageDocumentation
 *
 * Ask AI about one article, after NewsBlur's Ask AI: it checks what a reader
 * sends (a preset or their own question, the model they picked, the turns they
 * follow up on), says which model answers, and gives the cache key of a preset
 * answer. It calls no model and reads no table, so the browser can import it.
 */

import { isObject } from '@/domain/shared/json';
import {
  ANSWER_MODELS,
  HISTORY_TURNS,
  THINKING_MODEL,
  isAnswerModelName,
} from '@/domain/shared/shapes';
import {
  MAX_QUESTION_LENGTH,
  MAX_TURN_LENGTH,
  PRESET_QUESTIONS,
} from '@/domain/modules/answers/model';
import type {
  AnswerRequest,
  ArticleQuestion,
  Checked,
  PresetQuestion,
} from '@/domain/modules/answers/model';
import type { ChatMessage, ModelId } from '@/domain/shared/shapes';

/** A check's value when it passed, else its problems. */
interface Checkup<T> {
  readonly value?: T;
  readonly errors: readonly string[];
}

/** Error text for each member of a body that is not one the request allows. */
function strangers(
  body: Readonly<Record<string, unknown>>,
  allowed: readonly string[],
): string[] {
  return Object.keys(body)
    .filter((name) => !allowed.includes(name))
    .map((name) => `${name}: not a member of this request.`);
}

/** Checks one question's text under `key`: a string, not blank, within the limit. */
function checkQuestion(value: unknown, key: string): Checkup<string> {
  if (typeof value !== 'string') {
    return { errors: [`${key}: must be a string.`] };
  }
  const question = value.trim();
  if (!question) {
    return { errors: [`${key}: must not be blank.`] };
  }
  if (question.length > MAX_QUESTION_LENGTH) {
    return {
      errors: [`${key}: at most ${MAX_QUESTION_LENGTH} characters.`],
    };
  }
  return { value: question, errors: [] };
}

/** Checks one follow-up turn: role user or assistant, content within the limit, no other members. */
function checkTurn(turn: unknown, index: number): Checkup<ChatMessage> {
  const t = isObject(turn) ? turn : {};
  const extraKey = Object.keys(t).some((k) => k !== 'role' && k !== 'content');
  const role = t['role'];
  const roleOk = role === 'user' || role === 'assistant';
  if (
    !roleOk ||
    typeof t['content'] !== 'string' ||
    t['content'].length > MAX_TURN_LENGTH ||
    extraKey
  ) {
    return {
      errors: [
        `history[${index}]: must be {role: user|assistant, content} with at most ${MAX_TURN_LENGTH} characters.`,
      ],
    };
  }
  return { value: { role, content: t['content'] }, errors: [] };
}

/**
 * Checks the earlier turns of a follow-up: an array of at most
 * {@link HISTORY_TURNS} `{role, content}`, role `user` or `assistant`, content
 * a string of at most {@link MAX_TURN_LENGTH} characters.
 */
function checkHistory(value: unknown): Checkup<ChatMessage[]> {
  if (value === undefined) {
    return { value: [], errors: [] };
  }
  if (!Array.isArray(value) || value.length > HISTORY_TURNS) {
    return {
      errors: [`history: an array of at most ${HISTORY_TURNS} turns.`],
    };
  }
  const checked = value.map((turn: unknown, index) => checkTurn(turn, index));
  return {
    value: checked.flatMap((c) => (c.value ? [c.value] : [])),
    errors: checked.flatMap((c) => [...c.errors]),
  };
}

/** Asking the model about one article: checking the request and building the prompt. */
export class AnswersService {
  /** The preset question with this id, if there is one. */
  presetQuestion(id: string): PresetQuestion | undefined {
    return PRESET_QUESTIONS.find((p) => p.id === id);
  }

  /** The Workers AI model a checked request is answered by. */
  modelFor(request: Pick<AnswerRequest, 'model' | 'thinking'>): ModelId {
    return request.thinking ? THINKING_MODEL : ANSWER_MODELS[request.model];
  }

  /** The cache key of a preset answer: the preset and the model that gave it. */
  cacheKey(
    presetId: string,
    request: Pick<AnswerRequest, 'model' | 'thinking'>,
  ): string {
    if (request.thinking) {
      return `${presetId}:thinking`;
    }
    return request.model === 'fast' ? presetId : `${presetId}:${request.model}`;
  }

  /** Checks `POST /api/articles/{id}/answers`: one of `question_id` or `question`, and `history`. */
  parseRequest(
    body: Readonly<Record<string, unknown>>,
  ): Checked<AnswerRequest> {
    const model = body['model'] ?? 'fast';
    const chosenModel = isAnswerModelName(model) ? model : undefined;
    const thinking = body['thinking'] ?? false;
    const hasId = 'question_id' in body;
    const exactlyOne = hasId !== 'question' in body;
    const preset =
      exactlyOne && hasId && typeof body['question_id'] === 'string'
        ? this.presetQuestion(body['question_id'])
        : undefined;
    const text =
      exactlyOne && !hasId
        ? checkQuestion(body['question'], 'question')
        : undefined;
    const history = checkHistory(body['history']);
    const errors = [
      ...strangers(body, [
        'question_id',
        'question',
        'history',
        'model',
        'thinking',
      ]),
      ...(chosenModel === undefined
        ? [`model: one of ${Object.keys(ANSWER_MODELS).join(', ')}.`]
        : []),
      ...(typeof thinking === 'boolean' ? [] : ['thinking: true or false.']),
      ...(exactlyOne ? [] : ['question_id or question: send exactly one.']),
      ...(exactlyOne && hasId && !preset
        ? [
            `question_id: one of ${PRESET_QUESTIONS.map((p) => p.id).join(', ')}.`,
          ]
        : []),
      ...(text?.errors ?? []),
      ...history.errors,
    ];
    const custom: ArticleQuestion | undefined =
      text?.value === undefined
        ? undefined
        : { kind: 'custom', question: text.value };
    const question: ArticleQuestion | undefined = preset
      ? { kind: 'preset', preset }
      : custom;
    return errors.length > 0 || !question || chosenModel === undefined
      ? { ok: false, errors }
      : {
          ok: true,
          value: {
            question,
            history: history.value ?? [],
            model: chosenModel,
            thinking: thinking === true,
          },
        };
  }

  /** Checks a body that carries one question under `key`, and nothing else. */
  parseQuestion(
    body: Readonly<Record<string, unknown>>,
    key: 'question' | 'content',
  ): Checked<string> {
    const checked = checkQuestion(body[key], key);
    const errors = [...strangers(body, [key]), ...checked.errors];
    return errors.length > 0 || checked.value === undefined
      ? { ok: false, errors }
      : { ok: true, value: checked.value };
  }
}
