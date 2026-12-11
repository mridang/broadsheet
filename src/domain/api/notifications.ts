/**
 * @packageDocumentation
 *
 * How each of the person's feeds tells them about new stories, as a REST
 * resource keyed by the feed. Each runs as the signed-in person.
 */

import { Api, ApiError } from '@/lib/api';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/domain/api/feeds';
import {
  notificationResource,
  notificationRuleResource,
  parseNotificationInput,
  parseNotificationRuleInput,
} from '@/domain/api/notification-resource';
import { getDatabase } from '@/domain/db/client';
import { NotificationRepository } from '@/domain/notifications';
import type {
  NotificationRule,
  NotificationSetting,
} from '@/domain/notifications';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** What a PUT came to: the feed and its setting. */
interface Stored {
  readonly feedId: number;
  readonly setting: NotificationSetting;
  readonly created: boolean;
}

/**
 * `PUT /api/users/self/notifications/:feed_id` {filter?, channels}: tell the
 * person about new stories in one of their feeds. 201 the first time, 200 when
 * it replaced what was there; 400/415 for a bad body, 404 when the feed is not
 * theirs.
 *
 * `DELETE /api/users/self/notifications/:feed_id`: stop. 204, or 404 when the
 * feed did not notify.
 *
 * Both answer 401/403 when not signed in or cross-site.
 */
export function createNotificationItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  })
    .on('PUT', {
      input: parseNotificationInput,
      body: {
        notObject: 'The notification must be a JSON object.',
        invalid: 'The notification is not valid.',
      },
      handle: async ({
        input: setting,
        request,
        caller,
      }): Promise<Stored | undefined> => {
        const feedId = parseFeedId(idOf(request));
        if (feedId === undefined) {
          return undefined;
        }
        const stored = await new NotificationRepository(
          getDatabase(),
        ).setFeedNotification(caller, feedId, setting);
        if (!stored) {
          return undefined;
        }
        const result: Stored = { feedId, setting, created: stored.created };
        return result;
      },
      missing: 'feed',
      created: ({ created }) => created,
      location: ({ feedId }) => `/api/users/self/notifications/${feedId}`,
      view: ({ feedId, setting }) => notificationResource(feedId, setting),
    })
    .on('DELETE', {
      handle: async ({ request, caller }) => {
        const feedId = parseFeedId(idOf(request));
        if (
          feedId === undefined ||
          !(await new NotificationRepository(
            getDatabase(),
          ).removeFeedNotification(caller, feedId))
        ) {
          throw ApiError.notFound('notification');
        }
      },
    });
}

/** The notification controller bound to the production resolver. */
export const notificationItem = createNotificationItem();

/**
 * `POST /api/users/self/notifications/rules` {kind, value, is_regex?, scope?,
 * feed_id?, section_id?, channels}: be told about new stories a classifier
 * matches, as NewsBlur's classifier notifications do. 201 with the rule and
 * its `Location`; 400 for a bad body (or a feed or section that is not the
 * person's), 415 for a non-JSON body, 401/403 when not signed in or
 * cross-site.
 */
export function createNotificationRules(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('POST', {
    input: parseNotificationRuleInput,
    body: {
      notObject: 'The notification rule must be a JSON object.',
      invalid: 'The notification rule is not valid.',
    },
    handle: async ({ input, caller }) => {
      const rule = await new NotificationRepository(getDatabase()).addRule(
        caller,
        input,
      );
      if (!rule) {
        throw ApiError.badRequest('The notification rule is not valid.', [
          input.feed_id === undefined
            ? 'section_id: must name one of your sections.'
            : 'feed_id: must name one of your feeds.',
        ]);
      }
      return rule;
    },
    created: true,
    location: (rule: NotificationRule) =>
      `/api/users/self/notifications/rules/${rule.id}`,
    view: notificationRuleResource,
  });
}

/** The rule collection bound to the production resolver. */
export const notificationRules = createNotificationRules();

/**
 * `DELETE /api/users/self/notifications/rules/:id`: stop a rule. 204, 404
 * when the person has no such rule, 401/403 when not signed in or cross-site.
 */
export function createNotificationRuleItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('DELETE', {
    handle: async ({ request, caller }) => {
      const id = parseFeedId(idOf(request));
      if (
        id === undefined ||
        !(await new NotificationRepository(getDatabase()).removeRule(
          caller,
          id,
        ))
      ) {
        throw ApiError.notFound('notification rule');
      }
    },
  });
}

/** The rule item bound to the production resolver. */
export const notificationRuleItem = createNotificationRuleItem();
