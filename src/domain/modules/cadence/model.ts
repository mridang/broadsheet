/**
 * @packageDocumentation
 *
 * The fixed numbers of the background runs: the hour of the daily pipeline,
 * how long a finished import is kept, and how the steps that fetch or call the
 * model are retried.
 */

/** The hour, in UTC, at which the whole daily pipeline runs: 06:00. */
export const DAILY_HOUR = 6;

/** How long a finished import's progress is kept: a week, in milliseconds. */
export const IMPORT_KEPT_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * How a source's fetch is retried before it is recorded as failed. A fetch may
 * take a few minutes, and a feed that is briefly down is worth a second try.
 */
export const FETCH_STEP = {
  retries: { limit: 3, delay: '30 seconds', backoff: 'exponential' },
  timeout: '5 minutes',
} as const;

/**
 * How the steps that call Workers AI or Vectorize are retried. A model call
 * is slower and dearer than a fetch, so it gets fewer attempts.
 */
export const AI_STEP = {
  retries: { limit: 2, delay: '1 minute', backoff: 'exponential' },
  timeout: '10 minutes',
} as const;
