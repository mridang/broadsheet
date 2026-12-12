/**
 * @packageDocumentation
 *
 * Ask AI about one article: the ready-made questions, the checking of a
 * question a reader sends, the model they picked and the key a preset answer is
 * cached under. It touches no database and calls no model, so the reader's page
 * can import it.
 *
 * @example
 * ```ts
 * const answers = new AnswersService();
 * const checked = answers.parseRequest({ question_id: 'bullets' });
 * const key = checked.ok ? answers.cacheKey('bullets', checked.value) : '';
 * ```
 */

export {
  MAX_QUESTION_LENGTH,
  MAX_TURN_LENGTH,
  PRESET_QUESTIONS,
} from '@/domain/modules/answers/model';
export type {
  AnswerRequest,
  ArticleQuestion,
  Checked,
  PresetQuestion,
} from '@/domain/modules/answers/model';
export type { AnswersPorts } from '@/domain/modules/answers/ports';
export { AnswersService } from '@/domain/modules/answers/service';
export {
  ANSWER_MODELS,
  HISTORY_TURNS,
  THINKING_MODEL,
  isAnswerModelName,
} from '@/domain/shared/shapes';
export type { AnswerModelName } from '@/domain/shared/shapes';
