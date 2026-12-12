/**
 * @packageDocumentation
 *
 * Writing the briefings that came due, one Workflow step each: each step is
 * retried on its own, so one failing model call neither holds up nor reruns
 * the others. A briefing another run wrote meanwhile is skipped, and when a new
 * one is ready the reader's browsers are told about it.
 */

import { AI_STEP } from '@/domain/modules/cadence';
import { logError, logInfo, errorMessage } from '@/utils/log';
import type { EditionsService } from '@/domain/modules/editions';
import type { DueBriefing } from '@/domain/workflows/list-due-briefings';
import type { SendBriefingReady } from '@/domain/workflows/send-briefing-ready';
import type { WriteScheduledBriefing } from '@/domain/workflows/write-scheduled-briefing';
import type { WorkflowStep } from 'cloudflare:workers';

/** Writes the due briefings, step by step, and tells readers when they are ready. */
export class WriteDueBriefings {
  /**
   * @param editions - the briefings already written, which a step checks first
   * @param writer - writes and stores one briefing
   * @param push - tells the reader's browsers about a new briefing
   */
  constructor(
    readonly editions: EditionsService,
    readonly writer: WriteScheduledBriefing,
    readonly push: SendBriefingReady,
  ) {}

  /**
   * Write each due briefing as its own step, then push a notice for each one
   * that was written. A failure is logged and the next briefing is written.
   *
   * @param step - the Workflow step runner
   * @param env - the Worker's bindings, for the push
   * @param due - the briefings to write
   * @param at - the moment the run was started
   * @returns how many briefings there were and how many were written
   */
  async run(
    step: WorkflowStep,
    env: CloudflareEnv,
    due: readonly DueBriefing[],
    at: Date,
  ): Promise<{ due: number; written: number }> {
    const written = await due.reduce(async (previous, { user, slot, date }) => {
      const count = await previous;
      const failed = (error: unknown) => {
        logError({
          event: 'briefing.failed',
          user,
          slot,
          date,
          error: errorMessage(error),
        });
      };
      try {
        const done = await step.do(
          `brief user ${user} ${slot} ${date}`,
          AI_STEP,
          async () => {
            if (await this.editions.findBriefing(user, slot, date)) {
              return null;
            }
            const { briefing } = await this.writer.run(user, slot, date, at);
            return briefing?.status === 'complete'
              ? { id: briefing.id, title: briefing.title }
              : null;
          },
        );
        if (!done) {
          return count;
        }
        try {
          await step.do(
            `notify user ${user} of briefing ${done.id}`,
            async () =>
              this.push.run(env, user, done.id, done.title).then(() => null),
          );
        } catch (error) {
          failed(error);
        }
        return count + 1;
      } catch (error) {
        failed(error);
        return count;
      }
    }, Promise.resolve(0));
    logInfo({ event: 'briefings.completed', due: due.length, written });
    return { due: due.length, written };
  }
}
