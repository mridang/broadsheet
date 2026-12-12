/**
 * @packageDocumentation
 *
 * Telling a person a briefing they scheduled is ready: a push to each of their
 * browsers, opening the briefing. The scheduled briefing run calls it once the
 * briefing is written as complete.
 */

import type { NoticesService } from '@/domain/modules/notices';
import type {
  PushToBrowsers,
  PushEnvironment,
  PushOutcome,
} from '@/domain/workflows/push-to-browsers';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';

/** Pushes the briefing-ready notice to a person's browsers. */
export class SendBriefingReady {
  /**
   * @param pushes - the workflow that pushes to each browser
   * @param notices - the wording and links of the notice
   */
  constructor(
    readonly pushes: PushToBrowsers,
    readonly notices: NoticesService,
  ) {}

  /**
   * Tell every browser the person subscribed that a briefing (`title`, stored
   * as `id`) is ready. Does nothing when the VAPID keys are not set.
   *
   * @param env - the VAPID identity
   * @param userId - the person the briefing is for
   * @param id - the stored briefing's id
   * @param title - the briefing's title
   * @param fetcher - the fetch to use; the safe fetch when omitted
   * @returns how many browsers got it, failed, or were forgotten
   */
  async run(
    env: PushEnvironment,
    userId: number,
    id: number,
    title: string,
    fetcher?: SafeFetcher,
  ): Promise<PushOutcome> {
    return this.pushes.run(
      env,
      userId,
      this.notices.briefingReady(id, title),
      fetcher,
    );
  }
}
