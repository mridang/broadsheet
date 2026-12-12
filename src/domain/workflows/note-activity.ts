/**
 * @packageDocumentation
 *
 * Noting the day a person last used the app, so notifications stop for anyone
 * away for months (as NewsBlur stops them after 90 days). A signed-in API call
 * notes it, after the response has gone, and at most once a day per person in
 * each Worker isolate, so reading the paper does not cost a write a request.
 * The once-a-day memo lives on the instance, which the composition root builds
 * once per settings, so every request in an isolate shares it.
 */

import type { NotificationsService } from '@/domain/modules/notifications';

/** Today, UTC, as YYYY-MM-DD. */
const today = (now: Date): string => now.toISOString().slice(0, 10);

/** Notes that a person used the app, at most once a day per isolate. */
export class NoteActivity {
  /** The day each person was last noted by this instance. */
  readonly noted = new Map<number, string>();

  /**
   * @param notifications - the notifications service, which keeps the day
   */
  constructor(readonly notifications: NotificationsService) {}

  /**
   * Note that the person used the app today, unless this instance already did.
   * The caller decides when: the API schedules it after the response, so the
   * person never waits on the write.
   *
   * @param userId - the person who used the app
   * @param now - the moment of use, UTC day; defaults to now
   * @returns true when it wrote, false when today was already noted
   */
  async run(userId: number, now: Date = new Date()): Promise<boolean> {
    const day = today(now);
    if (this.noted.get(userId) === day) {
      return false;
    }
    // eslint-disable-next-line functional/immutable-data -- the memo of who was noted today is the point of this class
    this.noted.set(userId, day);
    await this.notifications.noteSeen(userId, day);
    return true;
  }
}
