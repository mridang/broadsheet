/**
 * @packageDocumentation
 *
 * The daily budgets a person has for asking the model: how many answers,
 * archive questions, classifier checks and transcriptions a day. Each budget is
 * counted over one UTC day, so every limit resets at the same moment for all.
 */

/**
 * How many questions of each kind a person may ask the model each day (UTC). A
 * cached answer does not count against them.
 */
export const DAILY_LIMITS = {
  answer: 50,
  assistant: 30,
  classifier: 500,
  transcription: 20,
} as const;

/** The start of a UTC day, and the seconds left until the next. */
export interface UsageDay {
  /** The start of the day, as stored timestamps write it. */
  readonly since: string;
  /** Seconds until the next UTC day begins, never less than one. */
  readonly retryAfter: number;
}

/** A kind of model question, each with its own daily budget in {@link DAILY_LIMITS}. */
export type UsageKind = keyof typeof DAILY_LIMITS;
