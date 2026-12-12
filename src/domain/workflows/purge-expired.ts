/**
 * @packageDocumentation
 *
 * The clean-up that runs on the cron: sign-in data past its expiry is deleted,
 * and so are the progress records of imports that finished over a week ago.
 * What is kept and from when comes from the cadence module; the two deletions
 * are given to the workflow, so a failure in one is logged and the cron goes on.
 */

import { logError, logInfo, errorMessage } from '@/utils/log';
import type { CadenceService } from '@/domain/modules/cadence';

/** Deletes sign-in data that has run out by a moment, given in Unix seconds. */
export interface AuthPurge {
  purge(now: number): Promise<void>;
}

/** Deletes the progress records of imports that finished before a moment. */
export interface ImportPurge {
  purgeFinished(before: Date): Promise<number>;
}

/** Deletes what no longer serves anyone. */
export class PurgeExpired {
  /**
   * @param cadence - decides the moments the clean-up keeps from
   * @param auth - deletes the expired sign-in data
   * @param imports - deletes the imports that finished too long ago
   */
  constructor(
    readonly cadence: CadenceService,
    readonly auth: AuthPurge,
    readonly imports: ImportPurge,
  ) {}

  /**
   * Delete the expired sign-in data and the old imports, as of `at`. The
   * result is logged, and a failure is logged rather than thrown.
   *
   * @param at - the time of the clean-up
   */
  async run(at: Date): Promise<void> {
    try {
      await this.auth.purge(this.cadence.authPurgeTime(at));
      const imports = await this.imports.purgeFinished(
        this.cadence.importRetentionStart(at),
      );
      logInfo({ event: 'purge.completed', imports });
    } catch (error) {
      logError({ event: 'purge.failed', error: errorMessage(error) });
    }
  }
}
