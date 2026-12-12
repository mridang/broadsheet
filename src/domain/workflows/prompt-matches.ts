/**
 * @packageDocumentation
 *
 * The stories in a prompt rule's scope that Workers AI says match it. Each
 * question counts against the person's daily AI classifier budget, as the prompt
 * classifiers' do, and the walk stops at the budget or at the most stories a
 * rule may notify about. None are asked without Workers AI, and a question the
 * model fails or will not answer matches nothing.
 */

import { PROMPT_BATCH } from '@/domain/modules/prompts';
import { STORIES_PER_FEED } from '@/domain/modules/audience';
import { errorMessage, logError } from '@/utils/log';
import type { PromptsService, PromptUsage } from '@/domain/modules/prompts';
import type {
  FollowedStory,
  NotificationRule,
} from '@/domain/modules/notifications';
import type { RulesService } from '@/domain/modules/rules';

/** Finds the stories a prompt rule's AI question says match. */
export class PromptMatches {
  /**
   * @param prompts - asks Workers AI whether a story matches the prompt
   * @param rules - says whether a story is in the rule's feed, section or anywhere
   * @param usage - the person's daily budget of classifier checks
   */
  constructor(
    readonly prompts: PromptsService,
    readonly rules: RulesService,
    readonly usage: PromptUsage,
  ) {}

  /**
   * The stories in a prompt rule's scope that Workers AI says match it, at most
   * {@link STORIES_PER_FEED}. Each question counts against the person's daily
   * AI classifier budget.
   *
   * @param env - the Workers AI binding, when it is bound
   * @param userId - the person the rule is theirs
   * @param rule - the prompt rule
   * @param followed - the stories of the edition from the feeds the person follows
   * @returns the stories the model said match, in order
   */
  async run(
    env: { readonly AI?: Pick<Ai, 'run'> },
    userId: number,
    rule: NotificationRule,
    followed: readonly FollowedStory[],
  ): Promise<FollowedStory[]> {
    if (!env.AI) {
      return [];
    }
    const candidates = followed
      .filter((story) => this.rules.inScope(rule, story))
      .slice(0, PROMPT_BATCH);
    const left = await this.usage.remaining(userId);
    const { matched } = await candidates.reduce<
      Promise<{ matched: FollowedStory[]; left: number }>
    >(
      async (previous, story) => {
        const state = await previous;
        if (state.matched.length >= STORIES_PER_FEED || state.left <= 0) {
          return state;
        }
        const remaining = state.left - 1;
        try {
          const hit = await this.prompts.askPrompt(rule.value, story);
          const next = {
            matched: hit ? [...state.matched, story] : state.matched,
            left: remaining,
          };
          try {
            await this.usage.record(userId);
          } catch (error) {
            logError({
              event: 'notification.prompt.failed',
              error: errorMessage(error),
            });
          }
          return next;
        } catch (error) {
          logError({
            event: 'notification.prompt.failed',
            error: errorMessage(error),
          });
          return { matched: state.matched, left: remaining };
        }
      },
      Promise.resolve({ matched: [] as FollowedStory[], left }),
    );
    return matched;
  }
}
