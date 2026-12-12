/**
 * @packageDocumentation
 *
 * Telling a person about one new story by each channel it is set for: a web
 * push to their browsers, an email, and a webhook `story` event. A story is
 * claimed first, so it goes out once however many feeds or rules found it; a
 * story already claimed is passed over and counts for nothing.
 */

import type {
  NotifiableStory,
  NotificationChannel,
  NotificationsService,
} from '@/domain/modules/notifications';
import type { NoticesService } from '@/domain/modules/notices';
import type { User } from '@/domain/modules/identity';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';
import type { DeliverWebhooks } from '@/domain/workflows/deliver-webhooks';
import type {
  MailEnvironment,
  SendNotificationEmail,
} from '@/domain/workflows/send-notification-email';
import type {
  PushEnvironment,
  PushToBrowsers,
} from '@/domain/workflows/push-to-browsers';

/** What one round of story notifications came to. */
export interface StoryNotifications {
  readonly stories: number;
  readonly pushed: number;
  readonly emailed: number;
  readonly hooked: number;
}

/** Everything delivering the stories of one run needs, shared by each of them. */
export interface StoryDelivery {
  /** The VAPID identity and the mail binding. */
  readonly env: PushEnvironment & MailEnvironment;
  /** The person the stories are for. */
  readonly userId: number;
  /** The person's address, which an email needs; undefined when unknown. */
  readonly user: Pick<User, 'id' | 'email'> | undefined;
  /** The fetch the deliveries use; the safe fetch when omitted. */
  readonly fetcher: SafeFetcher | undefined;
}

/** Delivers one story by each channel it is set for, once. */
export class DeliverStory {
  /**
   * @param notifications - claims the story, so it goes out once
   * @param pushes - the workflow that pushes to the person's browsers
   * @param emails - the workflow that emails the story
   * @param hooks - the workflow that delivers webhook events
   * @param notices - the wording of the push
   */
  constructor(
    readonly notifications: NotificationsService,
    readonly pushes: PushToBrowsers,
    readonly emails: SendNotificationEmail,
    readonly hooks: DeliverWebhooks,
    readonly notices: NoticesService,
  ) {}

  /**
   * Tell the person about one story, from `feed`, by each of `channels`. Does
   * nothing when the story was already claimed (by another feed or rule, or an
   * earlier run).
   *
   * @param d - what delivering the run's stories needs
   * @param feed - the feed the story is notified under, with its name
   * @param channels - the channels the feed or rule is set for
   * @param story - the story to tell about
   * @param totals - what the run has come to so far
   * @returns the totals with this story counted in
   */
  async run(
    d: StoryDelivery,
    feed: { readonly feed_id: number; readonly feed_title: string },
    channels: readonly NotificationChannel[],
    story: NotifiableStory,
    totals: StoryNotifications,
  ): Promise<StoryNotifications> {
    if (!(await this.notifications.claimDelivery(d.userId, story.id))) {
      return totals;
    }
    const title = story.title || story.url;
    const pushedTo = channels.includes('web')
      ? await this.pushes.run(
          d.env,
          d.userId,
          this.notices.storyReady(feed.feed_title, {
            id: story.id,
            headline: title,
          }),
          d.fetcher,
        )
      : undefined;
    const pushed = pushedTo?.sent ?? 0;
    const emailed =
      channels.includes('email') &&
      d.user &&
      (await this.emails.run(d.env, d.user, feed.feed_title, story))
        ? 1
        : 0;
    const hooked = channels.includes('webhook')
      ? await this.hooks.run(
          d.userId,
          'story',
          {
            article_id: String(story.id),
            feed_id: String(feed.feed_id),
            feed_title: feed.feed_title,
            title,
            url: story.url,
            ...(story.summary ? { summary: story.summary } : {}),
          },
          d.fetcher,
        )
      : 0;
    return {
      stories: totals.stories + 1,
      pushed: totals.pushed + pushed,
      emailed: totals.emailed + emailed,
      hooked: totals.hooked + hooked,
    };
  }
}
