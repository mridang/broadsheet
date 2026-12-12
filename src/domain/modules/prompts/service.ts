/**
 * @packageDocumentation
 *
 * NewsBlur's AI prompt classifiers: a person writes what they want more or
 * less of in their own words, and Workers AI is asked, story by story, whether
 * each matches. Every answer is kept, so a story is asked about once per
 * prompt; the paper then reads the kept answers (see `verdict`).
 */

import { errorMessage, logWarn } from '@/utils/log';
import {
  PROMPT_BATCH,
  PROMPT_MODEL,
  SUMMARY_CHARS,
  SYSTEM,
} from '@/domain/modules/prompts/model';
import type {
  PendingStory,
  PromptClassifier,
  StoryText,
} from '@/domain/modules/prompts/model';
import type { PromptFeed, PromptsPorts } from '@/domain/modules/prompts/ports';

const READ_ANSWER_PATTERN = /^\W*yes\b/iu;
const READ_ANSWER_PATTERN_2 = /^\W*no\b/iu;

/** One classifier's pass: the answers, the budget left, the questions asked. */
interface Scoring {
  readonly answers: ReadonlyMap<number, boolean>;
  readonly left: number;
  readonly asked: number;
  readonly stopped: boolean;
}

/** Judges a person's stories against their prompts and keeps the answers. */
export class PromptsService {
  constructor(readonly ports: PromptsPorts) {}

  /** The question asked about one story: the reader's ask, then the title and the start of the summary. */
  promptQuestion(prompt: string, story: StoryText): string {
    return `The reader asked for: ${prompt}\n\nStory: ${story.title ?? ''}\n${(
      story.summary ?? ''
    ).slice(0, SUMMARY_CHARS)}\n\nDoes the story match? Answer yes or no.`;
  }

  /** The model's answer as a match: true for yes, false for no, undefined for neither. */
  readAnswer(out: unknown): boolean | undefined {
    const text =
      typeof out === 'object' && out !== null && 'response' in out
        ? out.response
        : undefined;
    if (typeof text !== 'string') {
      return undefined;
    }
    if (READ_ANSWER_PATTERN.test(text)) {
      return true;
    }
    return READ_ANSWER_PATTERN_2.test(text) ? false : undefined;
  }

  /** Ask the model whether one story matches `prompt`. Throws when the model cannot be reached. */
  async askPrompt(
    prompt: string,
    story: StoryText,
  ): Promise<boolean | undefined> {
    const out = await this.ports.ai().run(PROMPT_MODEL, {
      messages: [
        { role: 'system', content: SYSTEM },
        { role: 'user', content: this.promptQuestion(prompt, story) },
      ],
      max_tokens: 3,
    });
    return this.readAnswer(out);
  }

  /**
   * Ask the model about the person's unjudged stories in `edition` and keep the
   * answers, stopping at the daily AI classifier budget. A story outside a
   * prompt's scope is kept as no match without asking; one with no answer is
   * asked again next time. Returns the number of questions asked.
   */
  async scorePrompts(userId: number, edition: string): Promise<number> {
    const pending = await this.ports.feeds.unscoredPrompts(
      userId,
      edition,
      PROMPT_BATCH,
    );
    if (pending.length === 0) {
      return 0;
    }
    const left = await this.ports.usage.remaining(userId);
    const feeds = await this.ports.feeds.listFeeds(userId);
    const bySource = new Map(feeds.map((f) => [f.source_id, f]));
    const tally = await pending.reduce<
      Promise<{ left: number; asked: number }>
    >(
      async (previous, { classifier, stories }) => {
        const state = await previous;
        const scoring = await this.scoreClassifier(
          userId,
          classifier,
          stories,
          bySource,
          state.left,
        );
        return { left: scoring.left, asked: state.asked + scoring.asked };
      },
      Promise.resolve({ left, asked: 0 }),
    );
    return tally.asked;
  }

  /** Whether a classifier's scope reaches a feed: one feed, one section, or every feed. */
  reaches(
    classifier: Pick<PromptClassifier, 'scope_feed_id' | 'scope_section_id'>,
    feed: PromptFeed | undefined,
  ): boolean {
    if (feed === undefined) {
      return false;
    }
    if (classifier.scope_feed_id !== null) {
      return feed.id === classifier.scope_feed_id;
    }
    return (
      classifier.scope_section_id === null ||
      feed.section_ids.includes(classifier.scope_section_id)
    );
  }

  /** Walk one classifier's stories in order, asking those in scope while the budget lasts. */
  async scoreClassifier(
    userId: number,
    classifier: PromptClassifier,
    stories: readonly PendingStory[],
    bySource: ReadonlyMap<number, PromptFeed>,
    left: number,
  ): Promise<Scoring> {
    const scoring = await stories.reduce<Promise<Scoring>>(
      async (previous, story) => {
        const state = await previous;
        if (state.stopped) {
          return state;
        }
        if (!this.reaches(classifier, bySource.get(story.source_id))) {
          return {
            ...state,
            answers: new Map(state.answers).set(story.id, false),
          };
        }
        if (state.left <= 0) {
          return { ...state, stopped: true };
        }
        const matched = await this.judge(userId, classifier.value, story);
        return {
          ...state,
          left: state.left - 1,
          asked: state.asked + 1,
          answers:
            matched === undefined
              ? state.answers
              : new Map(state.answers).set(story.id, matched),
        };
      },
      Promise.resolve({
        answers: new Map<number, boolean>(),
        left,
        asked: 0,
        stopped: false,
      }),
    );
    await this.ports.scores.savePromptScores(
      userId,
      classifier.id,
      scoring.answers,
    );
    return scoring;
  }

  /** Ask about one story and return its answer; a failed ask is logged and left for next time. */
  async judge(
    userId: number,
    prompt: string,
    story: PendingStory,
  ): Promise<boolean | undefined> {
    const answered = await this.askPrompt(prompt, story)
      .then((answer) => ({ answer }))
      .catch((error: unknown) => {
        logWarn({ event: 'prompt.failed', error: errorMessage(error) });
      });
    if (!answered) {
      return undefined;
    }
    await this.ports.usage.record(userId).catch((error: unknown) => {
      logWarn({ event: 'prompt.failed', error: errorMessage(error) });
    });
    return answered.answer;
  }
}
