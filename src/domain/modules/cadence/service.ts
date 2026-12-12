/**
 * @packageDocumentation
 *
 * The rules that decide when the background runs do their work. A cron firing
 * is either the whole daily pipeline or a quick fetch of the sources that are
 * due, and each clean-up keeps what is still in use and deletes what is not.
 * Every answer is a pure function of the moment it is asked about, so a run
 * started twice at the same moment decides the same way both times.
 */

import { DAILY_HOUR, IMPORT_KEPT_MS } from '@/domain/modules/cadence/model';

/** When the background runs start and what they keep. */
export class CadenceService {
  /**
   * Whether a cron firing at `time` starts the whole daily pipeline rather than
   * a fetch of the sources that are due. The daily run is the first five
   * minutes of the daily hour, because the cron fires every five minutes.
   *
   * @param time - the scheduled time, in milliseconds since the epoch
   * @returns true for the daily pipeline, false for a fetch only
   */
  isDailyRun(time: number): boolean {
    const at = new Date(time);
    return at.getUTCHours() === DAILY_HOUR && at.getUTCMinutes() < 5;
  }

  /**
   * The moment before which sign-in data has run out, as of `at`. Sign-in
   * stores its expiry times in whole seconds, so the moment is too.
   *
   * @param at - the time of the clean-up
   * @returns the time, in Unix seconds
   */
  authPurgeTime(at: Date): number {
    return Math.floor(at.getTime() / 1000);
  }

  /**
   * The earliest moment a finished import's progress is still kept from, as of
   * `at`. Anything that finished before it is no longer shown to anyone.
   *
   * @param at - the time of the clean-up
   * @returns the earliest finish time still kept
   */
  importRetentionStart(at: Date): Date {
    return new Date(at.getTime() - IMPORT_KEPT_MS);
  }
}
