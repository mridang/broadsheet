import { describe, expect, it } from '@jest/globals';

import {
  ANSWER_MODEL as ORIGINAL_ANSWER_MODEL,
  ASSISTANT_MODEL as ORIGINAL_ASSISTANT_MODEL,
  MISTRAL_MODEL as ORIGINAL_MISTRAL_MODEL,
  THINKING_MODEL as ORIGINAL_THINKING_MODEL,
} from '@/domain/modules/inference';
import { HISTORY_TURNS as ORIGINAL_HISTORY_TURNS } from '@/domain/modules/archive';
import {
  ANSWER_MODEL,
  ASSISTANT_MODEL,
  ANSWER_MODELS,
  HISTORY_TURNS,
  MISTRAL_MODEL,
  THINKING_MODEL,
} from '@/domain/modules/answers/model';

describe('copied model ids', () => {
  it.each([
    ['ANSWER_MODEL', ANSWER_MODEL, ORIGINAL_ANSWER_MODEL],
    ['ASSISTANT_MODEL', ASSISTANT_MODEL, ORIGINAL_ASSISTANT_MODEL],
    ['MISTRAL_MODEL', MISTRAL_MODEL, ORIGINAL_MISTRAL_MODEL],
    ['THINKING_MODEL', THINKING_MODEL, ORIGINAL_THINKING_MODEL],
  ])('%s is the inference module’s id', (_name, copy, original) => {
    expect(copy).toBe(original);
  });

  it('gives each reader pick the inference module’s model', () => {
    expect(ANSWER_MODELS).toEqual({
      fast: ORIGINAL_ANSWER_MODEL,
      large: ORIGINAL_ASSISTANT_MODEL,
      mistral: ORIGINAL_MISTRAL_MODEL,
    });
  });

  it('copies the history limit the archive module owns', () => {
    expect(HISTORY_TURNS).toBe(ORIGINAL_HISTORY_TURNS);
  });
});
