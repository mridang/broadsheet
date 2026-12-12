/**
 * @packageDocumentation
 *
 * Emailing one new story to the person it is for, under the feed's name. The
 * daily cap is checked first, and the story is counted as emailed only once the
 * mail service took it. Nothing is sent when email is not set up.
 */

import { storyEmail } from '@/domain/outbound/story-email';
import { DAILY_NOTIFICATION_EMAILS } from '@/domain/modules/audience';
import { SITE_TITLE } from '@/domain/modules/brand';
import { errorMessage, logError } from '@/utils/log';
import type {
  NotifiableStory,
  NotificationsService,
} from '@/domain/modules/notifications';
import type { User } from '@/domain/modules/identity';

/** The binding and sender address an email needs. */
export type MailEnvironment = Partial<
  Pick<CloudflareEnv, 'EMAIL' | 'EMAIL_FROM'>
>;

/** Emails one new story to a person, within the daily cap. */
export class SendNotificationEmail {
  /**
   * @param notifications - the notifications service, which counts the emails and marks the story
   */
  constructor(readonly notifications: NotificationsService) {}

  /**
   * Email one new story to the person. False when email is not set up, the
   * daily cap is reached, or the mail service refused.
   *
   * @param env - the mail binding and the sender address
   * @param user - the person to email
   * @param feedTitle - the feed the story came from; it prefixes the subject
   * @param story - the story to send
   * @returns true when the mail service took the email
   */
  async run(
    env: MailEnvironment,
    user: Pick<User, 'id' | 'email'>,
    feedTitle: string,
    story: NotifiableStory,
  ): Promise<boolean> {
    const { EMAIL: mail, EMAIL_FROM: from } = env;
    if (!mail || !from) {
      return false;
    }
    if (
      (await this.notifications.emailsToday(user.id)) >=
      DAILY_NOTIFICATION_EMAILS
    ) {
      return false;
    }
    const { subject, text, html } = storyEmail(story);
    try {
      await mail.send({
        from: { email: from, name: SITE_TITLE },
        to: user.email,
        subject: `${feedTitle}: ${subject}`,
        text,
        html,
      });
    } catch (error) {
      logError({
        event: 'notification.email.failed',
        error: errorMessage(error),
      });
      return false;
    }
    await this.notifications.markEmailed(user.id, story.id);
    return true;
  }
}
