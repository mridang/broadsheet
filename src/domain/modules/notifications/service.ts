/**
 * @packageDocumentation
 *
 * What the rest of the app asks of notifications: which feeds tell a person
 * about new stories and how, the rules that pick stories, what they were
 * already told, and the daily email caps. The delivering itself (push, email,
 * webhook) is a workflow's job; this service only keeps the facts.
 */

import type { NotificationsRepository } from '@/domain/modules/notifications/repository';

/** Notification settings, rules and delivery records. */
export class NotificationsService {
  constructor(readonly store: NotificationsRepository) {}

  /**
   * Set how one of the person's feeds notifies them. Undefined when the feed
   * is not theirs; `created` says whether it notified before.
   */
  async setFeedNotification(
    ...args: Parameters<NotificationsRepository['setFeedNotification']>
  ): ReturnType<NotificationsRepository['setFeedNotification']> {
    return this.store.setFeedNotification(...args);
  }

  /**
   * Stop a feed notifying. True when it did.
   */
  async removeFeedNotification(
    ...args: Parameters<NotificationsRepository['removeFeedNotification']>
  ): ReturnType<NotificationsRepository['removeFeedNotification']> {
    return this.store.removeFeedNotification(...args);
  }

  /**
   * The person's notifying feeds that they still follow and have not muted.
   */
  async feedNotifications(
    ...args: Parameters<NotificationsRepository['feedNotifications']>
  ): ReturnType<NotificationsRepository['feedNotifications']> {
    return this.store.feedNotifications(...args);
  }

  /**
   * Everyone who has a feed that notifies.
   */
  async notifiedUserIds(
    ...args: Parameters<NotificationsRepository['notifiedUserIds']>
  ): ReturnType<NotificationsRepository['notifiedUserIds']> {
    return this.store.notifiedUserIds(...args);
  }

  /**
   * The stories of a source's edition the person has not been told about,
   * newest first.
   */
  async undeliveredStories(
    ...args: Parameters<NotificationsRepository['undeliveredStories']>
  ): ReturnType<NotificationsRepository['undeliveredStories']> {
    return this.store.undeliveredStories(...args);
  }

  /**
   * Claim a story for the person, so no rerun tells them again. False when it
   * was claimed already.
   */
  async claimDelivery(
    ...args: Parameters<NotificationsRepository['claimDelivery']>
  ): ReturnType<NotificationsRepository['claimDelivery']> {
    return this.store.claimDelivery(...args);
  }

  /**
   * Note that a claimed story went to the person by email.
   */
  async markEmailed(
    ...args: Parameters<NotificationsRepository['markEmailed']>
  ): ReturnType<NotificationsRepository['markEmailed']> {
    return this.store.markEmailed(...args);
  }

  /**
   * How many notification emails the person got in the last day.
   */
  async emailsToday(
    ...args: Parameters<NotificationsRepository['emailsToday']>
  ): ReturnType<NotificationsRepository['emailsToday']> {
    return this.store.emailsToday(...args);
  }

  /**
   * Count a story the person emailed to some people, for the daily cap.
   */
  async recordStoryEmail(
    ...args: Parameters<NotificationsRepository['recordStoryEmail']>
  ): ReturnType<NotificationsRepository['recordStoryEmail']> {
    return this.store.recordStoryEmail(...args);
  }

  /**
   * How many stories the person emailed to others in the last day.
   */
  async storyEmailsToday(
    ...args: Parameters<NotificationsRepository['storyEmailsToday']>
  ): ReturnType<NotificationsRepository['storyEmailsToday']> {
    return this.store.storyEmailsToday(...args);
  }

  /**
   * Add a rule. Undefined when the feed or section it names is not the
   * person's.
   */
  async addRule(
    ...args: Parameters<NotificationsRepository['addRule']>
  ): ReturnType<NotificationsRepository['addRule']> {
    return this.store.addRule(...args);
  }

  /**
   * Remove one of the person's rules. True when they had it.
   */
  async removeRule(
    ...args: Parameters<NotificationsRepository['removeRule']>
  ): ReturnType<NotificationsRepository['removeRule']> {
    return this.store.removeRule(...args);
  }

  /**
   * The person's rules, oldest first.
   */
  async rules(
    ...args: Parameters<NotificationsRepository['rules']>
  ): ReturnType<NotificationsRepository['rules']> {
    return this.store.rules(...args);
  }

  /**
   * Everyone with a rule.
   */
  async ruleUserIds(
    ...args: Parameters<NotificationsRepository['ruleUserIds']>
  ): ReturnType<NotificationsRepository['ruleUserIds']> {
    return this.store.ruleUserIds(...args);
  }

  /**
   * The stories of an edition from every feed the person follows and has not
   * muted that they have not been told about, newest first.
   */
  async undeliveredFollowedStories(
    ...args: Parameters<NotificationsRepository['undeliveredFollowedStories']>
  ): ReturnType<NotificationsRepository['undeliveredFollowedStories']> {
    return this.store.undeliveredFollowedStories(...args);
  }

  /**
   * Note that the person used the app on a day (YYYY-MM-DD).
   */
  async noteSeen(
    ...args: Parameters<NotificationsRepository['noteSeen']>
  ): ReturnType<NotificationsRepository['noteSeen']> {
    return this.store.noteSeen(...args);
  }

  /**
   * The day the person last used the app, or undefined when never noted.
   */
  async lastSeen(
    ...args: Parameters<NotificationsRepository['lastSeen']>
  ): ReturnType<NotificationsRepository['lastSeen']> {
    return this.store.lastSeen(...args);
  }
}
