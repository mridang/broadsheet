/**
 * @packageDocumentation
 *
 * Laying out each reader's issue for an edition, and each custom edition's,
 * one Workflow step each. A reader's issue is laid out first, and only once it
 * exists is the reader told it is ready, so nobody is pointed at an issue that
 * failed. A failure is logged and the next reader or edition goes on.
 */

import { AI_STEP } from '@/domain/modules/cadence';
import { errorMessage, logError } from '@/utils/log';
import type { EditionsService } from '@/domain/modules/editions';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';
import type { PublishEditionIssue } from '@/domain/workflows/publish-edition-issue';
import type { PublishIssue } from '@/domain/workflows/publish-issue';
import type { SendIssueReady } from '@/domain/workflows/send-issue-ready';
import type { WorkflowStep } from 'cloudflare:workers';

/** Lays out the issues of an edition for every reader and every custom edition. */
export class LayOutIssues {
  /**
   * @param subscriptions - lists the readers
   * @param editions - lists the custom editions
   * @param publishIssue - lays out one reader's issue
   * @param sendIssueReady - tells a reader their issue is ready
   * @param publishEditionIssue - lays out one custom edition's issue
   */
  constructor(
    readonly subscriptions: SubscriptionsService,
    readonly editions: EditionsService,
    readonly publishIssue: PublishIssue,
    readonly sendIssueReady: SendIssueReady,
    readonly publishEditionIssue: PublishEditionIssue,
  ) {}

  /**
   * Lay out and announce each reader's issue, then lay out each custom
   * edition's, and count the issues that were laid out.
   *
   * @param step - the Workflow step runner
   * @param env - the bindings the model and the push use
   * @param edition - the day of the edition
   * @returns how many issues were laid out
   */
  async run(
    step: WorkflowStep,
    env: CloudflareEnv,
    edition: string,
  ): Promise<number> {
    const readers = await step.do('list readers', async () =>
      this.subscriptions.readerIds(),
    );
    const readerIssues = await readers.reduce(async (previous, reader) => {
      const count = await previous;
      try {
        await step.do(`lay out issue for user ${reader}`, AI_STEP, async () =>
          this.publishIssue.run(reader, edition),
        );
      } catch (error) {
        logError({
          event: 'issue.failed',
          user: reader,
          error: errorMessage(error),
        });
        return count;
      }
      try {
        await step.do(`notify user ${reader}`, async () =>
          this.sendIssueReady.run(env, reader, edition),
        );
      } catch (error) {
        logError({
          event: 'push.failed',
          user: reader,
          error: errorMessage(error),
        });
      }
      return count + 1;
    }, Promise.resolve(0));
    const papers = await step.do('list custom editions', async () =>
      this.editions.allCustomEditions(),
    );
    return papers.reduce(async (previous, paper) => {
      const count = await previous;
      try {
        await step.do(
          `lay out issue for edition ${paper.id}`,
          AI_STEP,
          async () => this.publishEditionIssue.run(paper, edition),
        );
        return count + 1;
      } catch (error) {
        logError({
          event: 'issue.failed',
          edition: paper.id,
          error: errorMessage(error),
        });
        return count;
      }
    }, Promise.resolve(readerIssues));
  }
}
