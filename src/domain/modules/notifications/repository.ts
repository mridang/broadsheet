/**
 * @packageDocumentation
 *
 * Data access for being told about new stories, as NewsBlur's per-feed
 * notifications are: which of a person's feeds notify them and how, which
 * stories they were already told about, and the counts behind the daily email
 * caps (stories emailed to the person, and stories they emailed to others).
 */

import { and, eq, gt, sql } from 'drizzle-orm';

import {
  feedNotifications,
  notificationDeliveries,
  notificationRules,
  storyEmails,
  userActivity,
} from '@/domain/db/schema';
import { isMember } from '@/domain/shared/members';
import {
  StoredSetting,
  RULE_KINDS,
  RULE_SCOPES,
} from '@/domain/modules/notifications/model';
import type {
  NotificationRule,
  NotificationRuleInput,
  NotificationSetting,
} from '@/domain/modules/notifications/model';
import type { Database } from '@/domain/db/client';

/** A stored rule row as a {@link NotificationRule}. */
function ruleOf(row: typeof notificationRules.$inferSelect): NotificationRule {
  return {
    id: row.id,
    kind: isMember(RULE_KINDS, row.kind) ? row.kind : 'title',
    value: row.value,
    is_regex: row.is_regex === 1,
    scope: isMember(RULE_SCOPES, row.scope) ? row.scope : 'all',
    ...(row.subscription_id === null ? {} : { feed_id: row.subscription_id }),
    ...(row.section_id === null ? {} : { section_id: row.section_id }),
    channels: StoredSetting.channels(row.channels),
    created_at: row.created_at,
  };
}

/** Queries over the notification tables. */
export class NotificationsRepository {
  constructor(readonly db: Database) {}

  /**
   * Set how one of the person's feeds notifies them. Undefined when the feed
   * is not theirs; `created` says whether it notified before.
   */
  async setFeedNotification(
    userId: number,
    feedId: number,
    setting: NotificationSetting,
  ): Promise<{ created: boolean } | undefined> {
    const [before] = await this.db
      .select({ id: feedNotifications.subscription_id })
      .from(feedNotifications)
      .where(
        and(
          eq(feedNotifications.user_id, userId),
          eq(feedNotifications.subscription_id, feedId),
        ),
      )
      .limit(1);
    const values = {
      filter: setting.filter,
      channels: JSON.stringify(setting.channels),
    };
    await this.db
      .insert(feedNotifications)
      .values({ user_id: userId, subscription_id: feedId, ...values })
      .onConflictDoUpdate({
        target: [feedNotifications.user_id, feedNotifications.subscription_id],
        set: values,
      });
    return { created: !before };
  }

  /** Stop a feed notifying. True when it did. */
  async removeFeedNotification(
    userId: number,
    feedId: number,
  ): Promise<boolean> {
    const removed = await this.db
      .delete(feedNotifications)
      .where(
        and(
          eq(feedNotifications.user_id, userId),
          eq(feedNotifications.subscription_id, feedId),
        ),
      )
      .returning({ id: feedNotifications.subscription_id });
    return removed.length > 0;
  }

  /** Everyone who has a feed that notifies. */
  async notifiedUserIds(): Promise<number[]> {
    const rows = await this.db
      .selectDistinct({ id: feedNotifications.user_id })
      .from(feedNotifications)
      .orderBy(feedNotifications.user_id);
    return rows.map((r) => r.id);
  }

  /**
   * Claim a story for the person, so no rerun tells them again. False when it
   * was claimed already.
   */
  async claimDelivery(userId: number, articleId: number): Promise<boolean> {
    const added = await this.db
      .insert(notificationDeliveries)
      .values({ user_id: userId, article_id: articleId })
      .onConflictDoNothing()
      .returning({ id: notificationDeliveries.article_id });
    return added.length > 0;
  }

  /** Note that a claimed story went to the person by email. */
  async markEmailed(userId: number, articleId: number): Promise<void> {
    await this.db
      .update(notificationDeliveries)
      .set({ emailed: 1 })
      .where(
        and(
          eq(notificationDeliveries.user_id, userId),
          eq(notificationDeliveries.article_id, articleId),
        ),
      );
  }

  /** How many notification emails the person got in the last day. */
  async emailsToday(userId: number): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(notificationDeliveries)
      .where(
        and(
          eq(notificationDeliveries.user_id, userId),
          sql`${notificationDeliveries.emailed} = 1`,
          gt(notificationDeliveries.created_at, sql`datetime('now', '-1 day')`),
        ),
      );
    return row?.n ?? 0;
  }

  /** Count a story the person emailed to `recipients` people. */
  async recordStoryEmail(
    userId: number,
    articleId: number,
    recipients: number,
  ): Promise<void> {
    await this.db
      .insert(storyEmails)
      .values({ user_id: userId, article_id: articleId, recipients })
      .run();
  }

  /** How many stories the person emailed to others in the last day. */
  async storyEmailsToday(userId: number): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)` })
      .from(storyEmails)
      .where(
        and(
          eq(storyEmails.user_id, userId),
          gt(storyEmails.created_at, sql`datetime('now', '-1 day')`),
        ),
      );
    return row?.n ?? 0;
  }

  /**
   * Add a rule. Undefined when the feed or section it names is not the
   * person's.
   */
  async addRule(
    userId: number,
    input: NotificationRuleInput,
  ): Promise<NotificationRule | undefined> {
    const [row] = await this.db
      .insert(notificationRules)
      .values({
        user_id: userId,
        kind: input.kind,
        value: input.value,
        is_regex: input.is_regex ? 1 : 0,
        scope: input.scope,
        subscription_id: input.feed_id ?? null,
        section_id: input.section_id ?? null,
        channels: JSON.stringify(input.channels),
      })
      .returning();
    return ruleOf(row!);
  }

  /** Remove one of the person's rules. True when they had it. */
  async removeRule(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(notificationRules)
      .where(
        and(
          eq(notificationRules.id, id),
          eq(notificationRules.user_id, userId),
        ),
      )
      .returning({ id: notificationRules.id });
    return removed.length > 0;
  }

  /** The person's rules, oldest first. */
  async rules(userId: number): Promise<NotificationRule[]> {
    const rows = await this.db
      .select()
      .from(notificationRules)
      .where(eq(notificationRules.user_id, userId))
      .orderBy(notificationRules.id);
    return rows.map((row) => ruleOf(row));
  }

  /** Everyone with a rule. */
  async ruleUserIds(): Promise<number[]> {
    const rows = await this.db
      .selectDistinct({ id: notificationRules.user_id })
      .from(notificationRules)
      .orderBy(notificationRules.user_id);
    return rows.map((r) => r.id);
  }

  /** Note that the person used the app on `day` (YYYY-MM-DD). */
  async noteSeen(userId: number, day: string): Promise<void> {
    await this.db
      .insert(userActivity)
      .values({ user_id: userId, last_seen_on: day })
      .onConflictDoUpdate({
        target: userActivity.user_id,
        set: { last_seen_on: day },
      });
  }

  /** The day the person last used the app, or undefined when never noted. */
  async lastSeen(userId: number): Promise<string | undefined> {
    const [row] = await this.db
      .select({ day: userActivity.last_seen_on })
      .from(userActivity)
      .where(eq(userActivity.user_id, userId))
      .limit(1);
    return row?.day;
  }
}
