/**
 * @packageDocumentation
 *
 * What the prompts module needs from outside itself. Judging a story needs the
 * AI model, the person's daily budget of judgements, the feeds and the stories
 * still to judge, and a place to keep each answer. Each is a port here, so the
 * module never imports the module or read model that owns it; the services are
 * wired where they are built.
 */

import type { PendingPrompt } from '@/domain/modules/prompts/model';
import type { Feed } from '@/domain/shared/shapes';

/** The feeds and the stories a prompt classifier still has to judge. */
export interface PromptFeeds {
  /**
   * The stories of `edition` in the person's feeds that each of their prompt
   * classifiers has not been asked about, at most `limit` for each classifier.
   */
  unscoredPrompts(
    userId: number,
    edition: string,
    limit: number,
  ): Promise<PendingPrompt[]>;
  /** The person's feeds, each with the sections it is filed under. */
  listFeeds(userId: number): Promise<Feed[]>;
}

/** Where the model's answers are kept, so a story is asked about once per prompt. */
export interface PromptScores {
  /**
   * Keep the answers one prompt classifier gave, by story id: true for a
   * match, false for no match. Stored as one batch.
   */
  savePromptScores(
    userId: number,
    classifierId: number,
    matches: ReadonlyMap<number, boolean>,
  ): Promise<void>;
}

/** The person's daily budget of AI classifier checks. */
export interface PromptUsage {
  /** How many more stories may be judged today. Never negative. */
  remaining(userId: number): Promise<number>;
  /** Count one judged story against today's budget. */
  record(userId: number): Promise<void>;
}

/** What the prompts module asks of the rest of the app. */
export interface PromptsPorts {
  /** The Workers AI binding, asked for when a question is put, which throws when it is not bound. */
  readonly ai: () => Pick<Ai, 'run'>;
  /** The person's daily budget of classifier checks. */
  readonly usage: PromptUsage;
  /** The feeds and the stories still to judge. */
  readonly feeds: PromptFeeds;
  /** Where the answers are kept. */
  readonly scores: PromptScores;
}
