/**
 * @packageDocumentation
 *
 * Telling a person about the new stories in an edition, as NewsBlur does. Each
 * feed they set to notify sends the stories they have not been told about, at
 * most {@link STORIES_PER_FEED} a feed, not disliked ones (unread) or only liked
 * ones (focus). Each notification rule then sends the stories from its feed,
 * section or every feed that it matches, at most {@link STORIES_PER_FEED} a rule,
 * and a prompt rule's stories are the ones Workers AI says match. A story goes
 * out once, whichever feed or rule found it first. Nobody away for more than
 * {@link INACTIVE_DAYS} days is told anything.
 */

import { verdict } from '@/domain/render/tiers';
import { STORIES_PER_FEED } from '@/domain/modules/audience';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';
import type { AudienceService } from '@/domain/modules/audience';
import type { IdentityService } from '@/domain/modules/identity';
import type { FiltersService } from '@/domain/modules/filters';
import type { NotificationsService } from '@/domain/modules/notifications';
import type { RulesService } from '@/domain/modules/rules';
import type { PushEnvironment } from '@/domain/workflows/push-to-browsers';
import type { MailEnvironment } from '@/domain/workflows/send-notification-email';
import type {
  DeliverStory,
  StoryNotifications,
} from '@/domain/workflows/deliver-story';
import type { PromptMatches } from '@/domain/workflows/prompt-matches';

/** What notifying needs: the VAPID identity, the mail binding and Workers AI. */
export type NotifyEnvironment = PushEnvironment &
  MailEnvironment & {
    /** Workers AI, which judges stories against prompt rules. */
    readonly AI?: Pick<Ai, 'run'>;
  };

/** Tells a person about the new stories in an edition, by each channel they chose. */
export class NotifyNewStories {
  /**
   * @param notifications - the feeds, rules and records of what was told
   * @param identity - the person's address
   * @param filters - the person's classifiers, which judge each story
   * @param rules - matches a rule's phrase or pattern against a story
   * @param audience - decides which stories notify, and who is still active
   * @param deliver - delivers one story by each channel
   * @param promptMatches - finds the stories a prompt rule's question says match
   */
  constructor(
    readonly notifications: NotificationsService,
    readonly identity: IdentityService,
    readonly filters: FiltersService,
    readonly rules: RulesService,
    readonly audience: AudienceService,
    readonly deliver: DeliverStory,
    readonly promptMatches: PromptMatches,
  ) {}

  /**
   * Tell the person about the new stories in `edition`, as NewsBlur does. A
   * story goes out once; web pushes go to every subscribed browser; emails go
   * to the person's own address, at most a day's cap, and only once Email
   * Sending is set up; webhooks get a `story` event.
   *
   * @param env - the VAPID identity, the mail binding and Workers AI
   * @param userId - the person to tell
   * @param edition - the day of the edition (YYYY-MM-DD)
   * @param fetcher - the fetch the deliveries use; the safe fetch when omitted
   * @returns what the run came to
   */
  async run(
    env: NotifyEnvironment,
    userId: number,
    edition: string,
    fetcher?: SafeFetcher,
  ): Promise<StoryNotifications> {
    const totals: StoryNotifications = {
      stories: 0,
      pushed: 0,
      emailed: 0,
      hooked: 0,
    };
    const [settings, rules] = await Promise.all([
      this.notifications.feedNotifications(userId),
      this.notifications.rules(userId),
    ]);
    if (settings.length === 0 && rules.length === 0) {
      return totals;
    }
    if (
      !this.audience.stillActive(
        await this.notifications.lastSeen(userId),
        edition,
      )
    ) {
      return totals;
    }
    const [training, user] = await Promise.all([
      this.filters.listClassifiers(userId),
      this.identity.getUser(userId),
    ]);
    const delivery = { env, userId, user, fetcher };
    const afterFeeds = await settings.reduce<Promise<StoryNotifications>>(
      async (previous, setting) => {
        const current = await previous;
        const unsent = await this.notifications.undeliveredStories(
          userId,
          setting.source_id,
          edition,
        );
        const fresh = unsent.filter((story) =>
          this.audience.notifies(setting.filter, verdict(story, training)),
        );
        return fresh
          .slice(0, STORIES_PER_FEED)
          .reduce<Promise<StoryNotifications>>(
            async (running, story) =>
              this.deliver.run(
                delivery,
                setting,
                setting.channels,
                story,
                await running,
              ),
            Promise.resolve(current),
          );
      },
      Promise.resolve(totals),
    );
    if (rules.length === 0) {
      return afterFeeds;
    }
    const followed = await this.notifications.undeliveredFollowedStories(
      userId,
      edition,
    );
    return rules.reduce<Promise<StoryNotifications>>(async (previous, rule) => {
      const current = await previous;
      const matched =
        rule.kind === 'prompt'
          ? await this.promptMatches.run(env, userId, rule, followed)
          : followed.filter((story) => this.rules.matchesRule(rule, story));
      return matched
        .slice(0, STORIES_PER_FEED)
        .reduce<Promise<StoryNotifications>>(
          async (running, story) =>
            this.deliver.run(
              delivery,
              story,
              rule.channels,
              story,
              await running,
            ),
          Promise.resolve(current),
        );
    }, Promise.resolve(afterFeeds));
  }
}
