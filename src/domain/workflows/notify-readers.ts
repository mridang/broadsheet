/**
 * @packageDocumentation
 *
 * Telling each reader with notifying feeds or rules about the new stories in
 * an edition, one Workflow step per reader. The readers are the people who
 * set a feed to notify or wrote a rule, each listed once. A reader whose
 * notification fails is logged and the next one is told.
 */

import { logError, errorMessage } from '@/utils/log';
import type { NotificationsService } from '@/domain/modules/notifications';
import type {
  NotifyEnvironment,
  NotifyNewStories,
} from '@/domain/workflows/notify-new-stories';
import type { WorkflowStep } from 'cloudflare:workers';

/** Tells every reader with notifying feeds or rules about an edition's new stories. */
export class NotifyReaders {
  /**
   * @param notifications - lists the readers who notify
   * @param notifyNewStories - tells one reader about the new stories
   */
  constructor(
    readonly notifications: NotificationsService,
    readonly notifyNewStories: NotifyNewStories,
  ) {}

  /**
   * Notify each reader, in user-id order, one step each.
   *
   * @param step - the Workflow step runner
   * @param env - the bindings the notifications send with
   * @param edition - the day of the edition
   */
  async run(
    step: WorkflowStep,
    env: NotifyEnvironment,
    edition: string,
  ): Promise<void> {
    const notified = await step.do('list notified readers', async () => {
      const [feeds, rules] = await Promise.all([
        this.notifications.notifiedUserIds(),
        this.notifications.ruleUserIds(),
      ]);
      return [...new Set([feeds, rules].flat())].toSorted((a, b) => a - b);
    });
    await notified.reduce(async (previous, reader) => {
      await previous;
      try {
        await step.do(`notify new stories for user ${reader}`, async () =>
          this.notifyNewStories.run(env, reader, edition),
        );
      } catch (error) {
        logError({
          event: 'notification.failed',
          user: reader,
          error: errorMessage(error),
        });
      }
    }, Promise.resolve());
  }
}
