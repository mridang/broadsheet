/**
 * @packageDocumentation
 *
 * Telling a person their issue for the day is ready: a push to each of their
 * browsers, opening that day's paper. The daily Workflow calls it once a
 * person's issue is written.
 */

import type { NoticesService } from '@/domain/modules/notices';
import type {
  PushToBrowsers,
  PushEnvironment,
  PushOutcome,
} from '@/domain/workflows/push-to-browsers';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';

/** Pushes the day's paper-ready notice to a person's browsers. */
export class SendIssueReady {
  /**
   * @param pushes - the workflow that pushes to each browser
   * @param notices - the wording and links of the notice
   */
  constructor(
    readonly pushes: PushToBrowsers,
    readonly notices: NoticesService,
  ) {}

  /**
   * Tell every browser the person subscribed that the issue for `edition`
   * (YYYY-MM-DD) is ready. Does nothing when the VAPID keys are not set.
   *
   * @param env - the VAPID identity
   * @param userId - the person whose issue is ready
   * @param edition - the day of the issue (YYYY-MM-DD)
   * @param fetcher - the fetch to use; the safe fetch when omitted
   * @returns how many browsers got it, failed, or were forgotten
   */
  async run(
    env: PushEnvironment,
    userId: number,
    edition: string,
    fetcher?: SafeFetcher,
  ): Promise<PushOutcome> {
    return this.pushes.run(
      env,
      userId,
      this.notices.issueReady(edition),
      fetcher,
    );
  }
}
