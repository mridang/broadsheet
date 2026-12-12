/**
 * @packageDocumentation
 *
 * The caps and the cut-offs that decide who is told about a story, and which
 * stories. They are plain values, so the workflow that sends notifications and
 * any test can read the same numbers the app enforces.
 */

/** Most stories one feed notifies about in one run, as NewsBlur caps it. */
export const STORIES_PER_FEED = 3;

/** Most notification emails one person gets in a day. */
export const DAILY_NOTIFICATION_EMAILS = 25;

/** How long someone may be away before notifications stop, in days. */
export const INACTIVE_DAYS = 90;

/** Which new stories a feed notifies about, as the person set it: not disliked, or liked only. */
export type AudienceFilter = 'focus' | 'unread';

/** A story's verdict for one person: super dislike, dislike, neutral or like. */
export type StoryScore = -2 | -1 | 0 | 1;
