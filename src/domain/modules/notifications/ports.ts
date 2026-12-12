/**
 * @packageDocumentation
 *
 * What the notifications module needs from outside itself. Its rules are about
 * the person's own feeds, sections and articles, and those tables belong to the
 * subscriptions, sections and articles modules. So it reads them through a
 * reader that the composition root supplies, and it owns only the notification
 * tables. The reader's joins are the read model in `workflows/read-models`.
 */

import type {
  FeedNotification,
  FollowedStory,
  NotifiableStory,
} from '@/domain/modules/notifications/model';

/** The reads of the person's feeds and stories that the notifications module needs. */
export interface NotificationsReads {
  /** The person's notifying feeds that they still follow and have not muted. */
  feedNotifications(userId: number): Promise<FeedNotification[]>;
  /** The stories of a source's edition the person has not been told about, newest first. */
  undeliveredStories(
    userId: number,
    sourceId: number,
    edition: string,
  ): Promise<NotifiableStory[]>;
  /** The stories of an edition from every feed the person follows and has not muted, untold. */
  undeliveredFollowedStories(
    userId: number,
    edition: string,
  ): Promise<FollowedStory[]>;
  /** Whether a feed is the person's. */
  ownsFeed(userId: number, feedId: number): Promise<boolean>;
  /** Whether a section is the person's. */
  ownsSection(userId: number, sectionId: number): Promise<boolean>;
}

/** The things the notifications module asks of the rest of the app. */
export interface NotificationsPorts {
  /** The reader of the person's feeds, sections and stories. */
  readonly reads: NotificationsReads;
}
