/**
 * @packageDocumentation
 *
 * Starting the briefing run from the cron: when briefings are due at a moment,
 * one Workflow run is started with the list, so the writing happens off the
 * cron's clock and each briefing is retried on its own. Nothing is started when
 * nothing is due, and a failure is logged rather than thrown back to the cron.
 */

import { errorMessage, logError, logInfo } from '@/utils/log';
import type { ListDueBriefings } from '@/domain/workflows/list-due-briefings';

/** Starts the briefing run for what came due, if anything did. */
export class StartBriefings {
  /**
   * @param due - lists the briefings due at a moment
   */
  constructor(readonly due: ListDueBriefings) {}

  /**
   * Start a briefing run for the briefings due at `at`, if there are any.
   *
   * @param env - the Worker's bindings, which hold the briefing Workflow
   * @param at - the moment the cron fired
   */
  async run(env: Pick<CloudflareEnv, 'BRIEFINGS'>, at: Date): Promise<void> {
    try {
      const due = await this.due.run(at);
      if (due.length === 0) {
        return;
      }
      const run = await env.BRIEFINGS.create({
        params: { due, at: at.toISOString() },
      });
      logInfo({ event: 'briefings.started', run: run.id, due: due.length });
    } catch (error) {
      logError({ event: 'briefings.failed', error: errorMessage(error) });
    }
  }
}
