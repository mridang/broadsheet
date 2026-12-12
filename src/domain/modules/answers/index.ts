/**
 * @packageDocumentation
 *
 * Ask AI about one article: the ready-made questions, the checking of a
 * question a reader sends, the model they picked and the key a preset answer is
 * cached under. It touches no database and calls no model, so the reader's page
 * can import it. The model ids it offers are copies of the inference module's,
 * and the tests assert that each copy matches.
 *
 * @example
 * ```ts
 * const answers = new AnswersService();
 * const checked = answers.parseRequest({ question_id: 'bullets' });
 * const key = checked.ok ? answers.cacheKey('bullets', checked.value) : '';
 * ```
 */

export {
  ANSWER_MODELS,
  HISTORY_TURNS,
  MAX_QUESTION_LENGTH,
  MAX_TURN_LENGTH,
  PRESET_QUESTIONS,
  THINKING_MODEL,
} from '@/domain/modules/answers/model';
export type {
  AnswerModelId,
  AnswerModelName,
  AnswerRequest,
  AnswerTurn,
  ArticleQuestion,
  Checked,
  PresetQuestion,
} from '@/domain/modules/answers/model';
export { AnswerModelNames } from '@/domain/modules/answers/model';
export type { AnswersPorts } from '@/domain/modules/answers/ports';
export { AnswersService } from '@/domain/modules/answers/service';
