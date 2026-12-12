/**
 * @packageDocumentation
 *
 * What leaves the paper on a person's behalf, as REST resources: the Web Push
 * configuration, the person's push subscriptions, their webhooks and their
 * feed tokens. Each personal endpoint runs as the signed-in person; nothing
 * here lists, since the settings page reads the rows itself.
 */

import { Api, ApiError } from '@/lib/api';
import { appOrigins, runtime } from '@/lib/cloudflare';
import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/app/_api/feeds';
import {
  feedTokenResource,
  parseFeedTokenInput,
  parsePushSubscriptionInput,
  parseWebhookInput,
  pushSubscriptionResource,
  webhookResource,
} from '@/domain/api/outbound-resource';
import { getDatabase } from '@/domain/db/client';
import { OutboundRepository } from '@/domain/outbound';
import { dataServices } from '@/domain/services';
import { randomToken, sha256Hex } from '@/domain/outbound/tokens';
import type { Auth } from '@/lib/endpoint';
import type { PushSubscription } from '@/domain/outbound';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** The public origin a request's absolute links are built on. */
const origin = (request: Request) => appOrigins.of(request);

/** The signed-in person is the caller, whose id is a number. */
function personal(resolver: CurrentUserResolver): Auth<number> {
  return { authenticate: async (request) => liveUid(request, resolver) };
}

/** A DELETE of one of the person's rows by the id at the end of the path. */
function removal(
  what: string,
  remove: (
    repo: OutboundRepository,
    uid: number,
    id: number,
  ) => Promise<boolean>,
  resolver: CurrentUserResolver,
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('DELETE', {
    handle: async ({ request, caller }) => {
      const id = parseFeedId(idOf(request));
      if (
        id === undefined ||
        !(await remove(new OutboundRepository(getDatabase()), caller, id))
      ) {
        throw ApiError.notFound(what);
      }
    },
  });
}

/**
 * `GET /api/push/configuration`: the VAPID public key a browser subscribes
 * with. Public. 503 when the server has none.
 */
export function createPushConfiguration(
  environment: () => {
    readonly VAPID_PUBLIC_KEY?: string;
  } = () => runtime.env(),
) {
  return new Api<undefined>({ auth: { authenticate: () => undefined } }).on(
    'GET',
    {
      handle: () => {
        const key = environment().VAPID_PUBLIC_KEY;
        if (!key) {
          throw new ApiError(
            503,
            '/problems/unavailable',
            'Service unavailable',
            'Push notifications are not set up on this server.',
            { headers: { 'Retry-After': '86400' } },
          );
        }
        return key;
      },
      view: (key) => ({ vapid_public_key: key }),
      headers: { 'Cache-Control': 'public, max-age=3600' },
    },
  );
}

/** The push-configuration controller bound to the runtime environment. */
export const pushConfiguration = createPushConfiguration();

const pushLocation = (s: PushSubscription) =>
  `/api/users/self/push/subscriptions/${s.id}`;

/**
 * `POST /api/users/self/push/subscriptions` {endpoint, keys}: tell this
 * browser when the day's issue is ready. 201 with its `Location`; 200 when the
 * endpoint was known (now the caller's, with the keys sent); 400 for a body
 * that is not a browser subscription, 415 for a non-JSON body, 401/403 when
 * not signed in or cross-site.
 */
export function createPushSubscriptionsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    input: parsePushSubscriptionInput,
    body: {
      notObject: 'The push subscription must be a JSON object.',
      invalid: 'The push subscription is not valid.',
    },
    handle: async ({ input, caller }) =>
      new OutboundRepository(getDatabase()).addPushSubscription(caller, input),
    created: ({ created: isNew }) => isNew,
    location: ({ subscription }) => pushLocation(subscription),
    view: ({ subscription }) => pushSubscriptionResource(subscription),
  });
}

/** The push-subscription collection bound to the production resolver. */
export const pushSubscriptionsCollection = createPushSubscriptionsCollection();

/**
 * `DELETE /api/users/self/push/subscriptions/:id`: stop telling a browser.
 * 204, 404 when the person has no such subscription.
 */
export const createPushSubscriptionItem = (
  resolver: CurrentUserResolver = lazyCookieResolver(),
) =>
  removal(
    'push subscription',
    async (repo, uid, id) => repo.removePushSubscription(uid, id),
    resolver,
  );

/** The push-subscription item bound to the production resolver. */
export const pushSubscriptionItem = createPushSubscriptionItem();

/**
 * `POST /api/users/self/webhooks` {url, events}: tell an https address about
 * saves and likes. 201 with the hook, its `Location` and, this once, the
 * `secret` deliveries are signed with; 400 or 415 for a bad body.
 */
export function createWebhooksCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    input: parseWebhookInput,
    body: {
      notObject: 'The webhook must be a JSON object.',
      invalid: 'The webhook is not valid.',
    },
    handle: async ({ input, caller }) =>
      new OutboundRepository(getDatabase()).addWebhook(
        caller,
        input.url,
        input.events,
        randomToken(),
      ),
    created: true,
    location: (hook) => `/api/users/self/webhooks/${hook.id}`,
    view: (hook) => webhookResource(hook, true),
  });
}

/** The webhook collection bound to the production resolver. */
export const webhooksCollection = createWebhooksCollection();

/** `DELETE /api/users/self/webhooks/:id`: stop the deliveries. 204 or 404. */
export const createWebhookItem = (
  resolver: CurrentUserResolver = lazyCookieResolver(),
) =>
  removal(
    'webhook',
    async (repo, uid, id) => repo.removeWebhook(uid, id),
    resolver,
  );

/** The webhook item bound to the production resolver. */
export const webhookItem = createWebhookItem();

/**
 * `POST /api/users/self/tokens` {scope, tag?, section_id?}: a token a feed
 * reader can fetch `/feed.xml` with. 201 with the token's `Location` and,
 * this once, the token and its `feed_url`; 400 for a bad body or a section
 * that is not the person's, 415 for a non-JSON body.
 */
export function createTokensCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    input: parseFeedTokenInput,
    body: {
      notObject: 'The token must be a JSON object.',
      invalid: 'The token is not valid.',
    },
    handle: async ({ input, caller, request }) => {
      const db = getDatabase();
      if (
        input.section_id !== undefined &&
        !(await dataServices(db).subscriptions.getSection(
          caller,
          input.section_id,
        ))
      ) {
        throw ApiError.badRequest('The token is not valid.', [
          'section_id: must name one of your sections.',
        ]);
      }
      if (
        input.search_id !== undefined &&
        !(await dataServices(db).filters.getSearch(caller, input.search_id))
      ) {
        throw ApiError.badRequest('The token is not valid.', [
          'search_id: must name one of your saved searches.',
        ]);
      }
      const token = randomToken();
      const row = await dataServices(db).tokens.add(
        caller,
        await sha256Hex(token),
        input,
      );
      return { row, token, origin: appOrigins.of(request) };
    },
    created: true,
    location: ({ row }) => `/api/users/self/tokens/${row.id}`,
    view: ({ row, token, origin: base }) =>
      feedTokenResource(row, { token, origin: base }),
  });
}

/** The token collection bound to the production resolver. */
export const tokensCollection = createTokensCollection();

/** `DELETE /api/users/self/tokens/:id`: revoke a feed token. 204 or 404. */
export const createTokenItem = (
  resolver: CurrentUserResolver = lazyCookieResolver(),
) =>
  removal(
    'token',
    async (_repo, uid, id) =>
      dataServices(getDatabase()).tokens.remove(uid, id),
    resolver,
  );

/** The token item bound to the production resolver. */
export const tokenItem = createTokenItem();
