/**
 * @packageDocumentation
 *
 * AI prompt classifiers: a person's own words about what they want more or less
 * of, judged story by story by Workers AI. Each answer is kept once, so a story
 * is asked about once per prompt, and the daily budget of questions is shared
 * with the other AI classifiers. The module owns no table; the feeds, the stored
 * answers and the budget reach it through its ports.
 *
 * @example
 * ```ts
 * const prompts = new PromptsService({ ai, usage, feeds, scores });
 * const asked = await prompts.scorePrompts(userId, '2026-11-01');
 * const hit = await prompts.askPrompt('systems languages', story);
 * ```
 */

export { PROMPT_BATCH, PROMPT_MODEL } from '@/domain/modules/prompts/model';
export type { PendingPrompt, StoryText } from '@/domain/modules/prompts/model';
export type {
  PromptFeeds,
  PromptScores,
  PromptsPorts,
  PromptUsage,
} from '@/domain/modules/prompts/ports';
export { PromptsService } from '@/domain/modules/prompts/service';
