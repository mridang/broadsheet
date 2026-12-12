/**
 * @packageDocumentation
 *
 * What an Ask AI question is made of: the ready-made questions offered beside
 * an article, a question a reader asks (their own or a preset), the request that
 * carries it with the turns it follows up on, the models a reader may pick, and
 * the limits a question must keep to. The model ids are copies of the inference
 * module's, and the history limit is a copy of the archive module's. The tests
 * in `model.test.ts` assert that each copy equals its original.
 */

/** Copy of the inference module's `ANSWER_MODEL`, the model that answers by default. */
export const ANSWER_MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';

/** Copy of the inference module's `ASSISTANT_MODEL`, the larger model a reader may pick. */
export const ASSISTANT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

/** Copy of the inference module's `MISTRAL_MODEL`, the mid-sized model a reader may pick. */
export const MISTRAL_MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';

/** Copy of the inference module's `THINKING_MODEL`, the model that thinks before it answers. */
export const THINKING_MODEL = '@cf/deepseek-ai/deepseek-r1-distill-qwen-32b';

/** Copy of the archive module's `HISTORY_TURNS`: the earlier turns a follow-up may carry. */
export const HISTORY_TURNS = 6;

/** Longest question accepted, in characters. */
export const MAX_QUESTION_LENGTH = 500;

/** Longest earlier turn accepted in a follow-up, in characters. */
export const MAX_TURN_LENGTH = 4000;

/** A ready-made question a reader can ask about an article with one click. */
export interface PresetQuestion {
  /** The id a request names the question by. */
  readonly id: string;
  /** The words on the button. */
  readonly label: string;
  /** The question the model is asked. */
  readonly question: string;
}

/** The questions offered beside the box on an article's page, in order. */
export const PRESET_QUESTIONS: readonly PresetQuestion[] = [
  {
    id: 'sentence',
    label: 'Summarise in one sentence',
    question:
      'Summarise this story in one concise sentence: its main point or most important information.',
  },
  {
    id: 'bullets',
    label: 'Summarise in bullet points',
    question:
      'Summarise the key points of this story as three to five bullet points.',
  },
  {
    id: 'paragraph',
    label: 'Summarise in a paragraph',
    question:
      'Summarise this story in one paragraph of three to five sentences, with its main points and key details.',
  },
  {
    id: 'context',
    label: 'Context and background',
    question:
      'Explain the context and background of this story: the broader situation, the history that matters and why the story matters.',
  },
  {
    id: 'people',
    label: 'Key people',
    question:
      'Who are the key people in this story? Explain who they are, their roles and how they relate to each other.',
  },
  {
    id: 'arguments',
    label: 'Main arguments',
    question:
      'What are the main arguments or positions in this story? Include each perspective it discusses.',
  },
  {
    id: 'other-side',
    label: 'The other side',
    question:
      'What would someone who disagrees with this story argue? Give the strongest case.',
  },
  {
    id: 'factcheck',
    label: 'Fact check',
    question:
      'Fact check this story: list its key factual claims and note any that need verification or context. Say where you cannot verify a claim without other sources.',
  },
];

/** A question about an article: a preset one by id, or the reader's own. */
export type ArticleQuestion =
  | { readonly kind: 'preset'; readonly preset: PresetQuestion }
  | { readonly kind: 'custom'; readonly question: string };

/** One earlier turn of a conversation a follow-up carries. */
export interface AnswerTurn {
  /** Who wrote the turn. */
  readonly role: 'user' | 'assistant';
  /** The text of the turn. */
  readonly content: string;
}

/** A checked question about an article with the turns it follows up on. */
export interface AnswerRequest {
  /** The question, preset or the reader's own. */
  readonly question: ArticleQuestion;
  /** The earlier turns the question follows up on, oldest first. */
  readonly history: readonly AnswerTurn[];
  /** The model picked; `fast` unless the reader chose. */
  readonly model: AnswerModelName;
  /** Whether to answer with the model that thinks first. */
  readonly thinking: boolean;
}

/**
 * A checked request body, or what was wrong with it. Every problem is listed,
 * so the reader can fix them all in one go.
 */
export type Checked<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * The models a reader may pick for Ask AI, by name, after NewsBlur's model
 * choice. All are Workers AI models, so none needs a key of its own.
 */
export const ANSWER_MODELS = {
  fast: ANSWER_MODEL,
  large: ASSISTANT_MODEL,
  mistral: MISTRAL_MODEL,
} as const;

/** A model a reader may pick for Ask AI. */
export type AnswerModelName = keyof typeof ANSWER_MODELS;

/** A Workers AI model id an answer is asked of: a reader's pick, or the thinking model. */
export type AnswerModelId =
  (typeof ANSWER_MODELS)[AnswerModelName] | typeof THINKING_MODEL;

/**
 * Tells whether a value names one of the models a reader may pick. It is a
 * class so the page and the service can both hold one; it keeps no state.
 */
export class AnswerModelNames {
  /**
   * Whether a value names one of the models a reader may pick.
   *
   * @param value - the value to check, as it came from a request
   * @returns true when it is one of the names in {@link ANSWER_MODELS}
   */
  isName(value: unknown): value is AnswerModelName {
    return typeof value === 'string' && Object.hasOwn(ANSWER_MODELS, value);
  }
}
