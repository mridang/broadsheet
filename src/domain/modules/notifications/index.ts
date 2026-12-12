/**
 * @packageDocumentation
 *
 * Notifications: which of a person's feeds tell them about new stories and
 * through which channel (web push, email, webhook), the rules that pick
 * stories by title, author or text, which stories they were already told about,
 * and the counts behind the daily email caps.
 *
 * @example
 * ```ts
 * const notifications = new NotificationsService(new NotificationsRepository(db), {
 *   reads: new NotificationsReadModel(db),
 * });
 * await notifications.setFeedNotification(userId, feedId, {
 *   filter: 'unread',
 *   channels: ['web', 'email'],
 * });
 * const rules = await notifications.rules(userId);
 * ```
 */

export {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_FILTERS,
  REGEX_KINDS,
  RULE_KINDS,
  RULE_SCOPES,
} from '@/domain/modules/notifications/model';
export type {
  FeedNotification,
  FollowedStory,
  NotifiableStory,
  NotificationChannel,
  NotificationFilter,
  NotificationRule,
  NotificationRuleInput,
  NotificationSetting,
  RuleKind,
  RuleScope,
} from '@/domain/modules/notifications/model';
export type {
  NotificationsPorts,
  NotificationsReads,
} from '@/domain/modules/notifications/ports';
export { NotificationsRepository } from '@/domain/modules/notifications/repository';
export { NotificationsService } from '@/domain/modules/notifications/service';
