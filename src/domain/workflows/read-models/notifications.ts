/**
 * @packageDocumentation
 *
 * The notifications read model. Deciding what a person is told about joins the
 * notification tables to the feeds, sources, sections and articles they follow,
 * and the stories to whether they were already told. Those joins filter, order
 * and page on rows of other modules, so they cannot move into memory without
 * changing results. The SQL is kept unchanged here and is listed as a read-model
 * exception in `AGENTS.md`. The notifications module reads its own tables only.
 */

import { and, desc, eq, sql } from 'drizzle-orm';
import {
  articles,
  feedNotifications,
  notificationDeliveries,
  sections,
  sources,
  subscriptions,
} from '@/domain/db/schema';
import { notMuted } from '@/domain/shared/muted';
import { StoredSetting } from '@/domain/modules/notifications/model';
import type {
  FeedNotification,
  FollowedStory,
  NotifiableStory,
} from '@/domain/modules/notifications/model';
import type { Database } from '@/domain/db/client';

/**
 * The article is none the person was told about. Probed for each candidate
 * through the key (user_id, article_id).
 */
function notDelivered(userId: number) {
  return sql`not exists (select 1 from ${notificationDeliveries} as told where told.user_id = ${userId} and told.article_id = ${articles.id})`;
}

/** Reads the notification joins, and answers whether a feed or section is the person's. */
export class NotificationsReadModel {
  /** @param db - the database the joins run on */
  constructor(readonly db: Database) {}

  /**
   * Whether a feed is the person's, so a notification may be set on it.
   *
   * @param userId - the person
   * @param feedId - the feed (subscription) id
   * @returns true when the feed is theirs
   */
  async ownsFeed(userId: number, feedId: number): Promise<boolean> {
    const [feed] = await this.db
      .select({ id: subscriptions.id })
      .from(subscriptions)
      .where(
        and(eq(subscriptions.id, feedId), eq(subscriptions.user_id, userId)),
      )
      .limit(1);
    return feed !== undefined;
  }

  /**
   * Whether a section is the person's, so a rule may name it.
   *
   * @param userId - the person
   * @param sectionId - the section id
   * @returns true when the section is theirs
   */
  async ownsSection(userId: number, sectionId: number): Promise<boolean> {
    const [section] = await this.db
      .select({ id: sections.id })
      .from(sections)
      .where(and(eq(sections.id, sectionId), eq(sections.user_id, userId)))
      .limit(1);
    return section !== undefined;
  }

  /** The person's notifying feeds that they still follow and have not muted. */
  async feedNotifications(userId: number): Promise<FeedNotification[]> {
    const rows = await this.db
      .select({
        feed_id: subscriptions.id,
        source_id: subscriptions.source_id,
        title: subscriptions.title_override,
        source_title: sources.title,
        url: sources.url,
        filter: feedNotifications.filter,
        channels: feedNotifications.channels,
      })
      .from(feedNotifications)
      .innerJoin(
        subscriptions,
        eq(feedNotifications.subscription_id, subscriptions.id),
      )
      .innerJoin(sources, eq(subscriptions.source_id, sources.id))
      .where(and(eq(feedNotifications.user_id, userId), notMuted))
      .orderBy(subscriptions.id);
    return rows.map((r) => ({
      feed_id: r.feed_id,
      source_id: r.source_id,
      feed_title: r.title || r.source_title || r.url,
      filter: StoredSetting.filterKind(r.filter),
      channels: StoredSetting.channels(r.channels),
    }));
  }

  /**
   * The stories of a source's edition the person has not been told about,
   * newest first.
   */
  async undeliveredStories(
    userId: number,
    sourceId: number,
    edition: string,
  ): Promise<NotifiableStory[]> {
    return this.db
      .select({
        id: articles.id,
        title: articles.title,
        url: articles.url,
        source: articles.source,
        summary: articles.summary,
      })
      .from(articles)
      .where(
        and(
          eq(articles.source_id, sourceId),
          eq(articles.edition, edition),
          notDelivered(userId),
        ),
      )
      .orderBy(desc(articles.published_at), desc(articles.id));
  }

  /**
   * The stories of `edition` from every feed the person follows and has not
   * muted that they have not been told about, newest first.
   */
  async undeliveredFollowedStories(
    userId: number,
    edition: string,
  ): Promise<FollowedStory[]> {
    const rows = await this.db
      .select({
        id: articles.id,
        title: articles.title,
        url: articles.url,
        source: articles.source,
        summary: articles.summary,
        body_text: articles.body_text,
        feed_id: subscriptions.id,
        section_id: subscriptions.section_id,
        title_override: subscriptions.title_override,
        source_title: sources.title,
        feed_url: sources.url,
      })
      .from(articles)
      .innerJoin(subscriptions, eq(articles.source_id, subscriptions.source_id))
      .innerJoin(sources, eq(subscriptions.source_id, sources.id))
      .where(
        and(
          eq(subscriptions.user_id, userId),
          eq(subscriptions.muted, 0),
          eq(articles.edition, edition),
          notDelivered(userId),
        ),
      )
      .orderBy(desc(articles.published_at), desc(articles.id));
    return rows.map(({ title_override, source_title, feed_url, ...story }) => ({
      ...story,
      feed_title: title_override || source_title || feed_url,
    }));
  }
}
