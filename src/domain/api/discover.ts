/**
 * @packageDocumentation
 *
 * Discovering feeds, after NewsBlur's discover and recommendations:
 *
 * - `GET /api/feeds/trending?kind&days&limit`: popular, rising, hidden-gem
 * and new sources.
 * - `GET /api/sources?q&limit` (see `api/sources`): search the sources
 *   anyone follows (the feed autocomplete).
 * - `GET /api/podcasts?q&limit`: podcasts by iTunes Search, with their feeds.
 * - `POST /api/feeds/conversions` {url} or {google_news}: the feed of a
 *   newsletter, blog or channel address, or a Google News feed.
 * - `GET /api/news/topics`: the Google News topics a feed can follow.
 * - `GET`/`POST /api/feeds/recommendations` and
 *   `PATCH /api/feeds/recommendations/{id}`: feeds put forward for everyone,
 *   approved or declined by a curator (an address in `CURATOR_EMAILS`).
 *
 * Following any of them is `POST /api/feeds` with the feed's address.
 */

import { z } from 'zod';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
  sessionUser,
} from '@/domain/api/auth';
import { rfc3339, parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/domain/api/feeds';
import {
  convertToFeed,
  GOOGLE_NEWS_TOPICS,
  googleNewsFeed,
  podcastsFrom,
} from '@/domain/discover';
import { isMember } from '@/domain/members';
import { isObject } from '@/domain/json';
import { getDatabase } from '@/domain/db/client';
import { Repository } from '@/domain/repository';
import { Api, ApiError } from '@/lib/api';
import { paging } from '@/lib/api/paging';
import { appOrigins, runtime } from '@/lib/cloudflare';
import type { Parse } from '@/lib/endpoint';
import type { Conversion } from '@/domain/discover';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type {
  FeedRecommendation,
  RankedSource,
  TrendingKind,
  User,
} from '@/domain/repository';

const PARSE_RECOMMENDATION_PATTERN = /^https?:\/\/\S+$/iu;

/** Who is calling: the signed-in person's id, as the cookie's live session says. */
const signedIn = (resolver: CurrentUserResolver) => ({
  authenticate: async (request: Request) => liveUid(request, resolver),
});

/** The public origin, which the `self` and `next` links of a list are built on. */
const origin = (request: Request) => appOrigins.of(request);

/** No-cache, for a personal list. */
const PERSONAL = { 'Cache-Control': 'private, no-cache' };

/** A list's parameters, refusing any not in `allowed`. */
function params(request: Request, allowed: readonly string[]) {
  const query = new URL(request.url).searchParams;
  const errors = new Set(query.keys())
    .values()
    .filter((key) => !allowed.includes(key) && key !== 'limit')
    .map((key) => `${key}: not a parameter of this list.`)
    .toArray();
  if (errors.length > 0) {
    throw ApiError.badRequest('The request is not valid.', errors);
  }
  const limit = paging.parseLimit(query.get('limit'), 10);
  return { get: (key: string) => query.get(key), limit };
}

/** A source on the wire, as trending lists and searches show it. */
export interface RankedSourceResource {
  readonly url: string;
  readonly title?: string;
  readonly followers: number;
  readonly followed: boolean;
}

/** The API's view of a ranked source. */
export function rankedSourceResource(
  source: RankedSource,
): RankedSourceResource {
  return {
    url: source.url,
    ...(source.title ? { title: source.title } : {}),
    followers: source.followers,
    followed: source.followed,
  };
}

/** The kinds of trending list. */
const TRENDING: readonly TrendingKind[] = [
  'popular',
  'rising',
  'hidden',
  'new',
];

/** Check the trending query: a known `kind`, `days` from 1 to 90, and the limit. */
function trendingQuery(request: Request) {
  const p = params(request, ['kind', 'days']);
  const requested = p.get('kind') ?? 'popular';
  const kind = isMember(TRENDING, requested) ? requested : undefined;
  const days = Number(p.get('days') ?? 7);
  const errors = [
    ...(kind === undefined ? [`kind: one of ${TRENDING.join(', ')}.`] : []),
    ...(Number.isInteger(days) && days >= 1 && days <= 90
      ? []
      : ['days: a whole number from 1 to 90.']),
  ];
  if (errors.length > 0 || kind === undefined) {
    throw ApiError.badRequest('The request is not valid.', errors);
  }
  return { kind, days, limit: p.limit };
}

/**
 * `GET /api/feeds/trending?kind&days&limit`: sources trending by `kind`
 * (`popular` by default) over the last `days` days (7 by default, at most 90),
 * as one page. 400 for a bad parameter, 401 when not signed in.
 */
export function createTrendingFeeds(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: signedIn(resolver), origin }).on('GET', {
    list: true,
    headers: PERSONAL,
    view: rankedSourceResource,
    handle: async ({ caller: uid, request }) => {
      const { kind, days, limit } = trendingQuery(request);
      return {
        items: await new Repository(getDatabase()).trendingSites(
          uid,
          kind,
          days,
          limit,
        ),
      };
    },
  });
}

/** The trending-feeds controller bound to the production resolver. */
export const trendingFeeds = createTrendingFeeds();

/** How long a search service may take, in milliseconds. */
const UPSTREAM_TIMEOUT = 10_000;

/** The 502 for a search service that failed. */
function upstreamFailed(service: string): ApiError {
  return new ApiError(
    502,
    '/problems/upstream-failed',
    'Bad gateway',
    `${service} did not answer. Try again later.`,
  );
}

/** What a public search service answers: its list of results. */
export interface SearchAnswer {
  readonly results?: unknown;
}

/** Fetch JSON from a public search service, or undefined when it fails. */
export async function fetchJson(
  url: string,
): Promise<SearchAnswer | undefined> {
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Broadsheet/1.0 (feed reader)',
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT),
    });
    return res.ok ? await res.json() : undefined;
  } catch {
    return undefined;
  }
}

/** A search's text, required. */
function searchText(p: ReturnType<typeof params>): string {
  const q = (p.get('q') ?? '').trim();
  if (!q || q.length > 200) {
    throw ApiError.badRequest('The search is not valid.', [
      'q: from 1 to 200 characters.',
    ]);
  }
  return q;
}

/**
 * `GET /api/podcasts?q&limit`: podcasts found by iTunes Search, each with its
 * feed, as one page. 400 for a bad parameter, 401 when not signed in, 502 when
 * iTunes does not answer.
 */
export function createPodcastsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  get: typeof fetchJson = fetchJson,
) {
  return new Api<number>({ auth: signedIn(resolver), origin }).on('GET', {
    list: true,
    headers: { 'Cache-Control': 'private, max-age=300' },
    handle: async ({ request }) => {
      const p = params(request, ['q']);
      const q = searchText(p);
      const body = await get(
        `https://itunes.apple.com/search?${new URLSearchParams({
          term: q,
          media: 'podcast',
          entity: 'podcast',
          limit: String(p.limit),
        })}`,
      );
      if (body === undefined) {
        throw upstreamFailed('iTunes');
      }
      return { items: podcastsFrom(body) };
    },
  });
}

/** The podcasts controller bound to the production resolver. */
export const podcastsCollection = createPodcastsCollection();

/** Check a conversion request: exactly one of `url` and `google_news`. */
export function parseConversion(
  body: Readonly<Record<string, unknown>>,
): { ok: true; value: Conversion } | { ok: false; errors: string[] } {
  const errors = [
    ...Object.keys(body)
      .filter((k) => k !== 'url' && k !== 'google_news')
      .map((k) => `${k}: not a member of this request.`),
    ...('url' in body === 'google_news' in body
      ? ['url or google_news: send exactly one.']
      : []),
  ];
  if (errors.length > 0) {
    return { ok: false, errors };
  }
  if ('url' in body) {
    const found =
      typeof body['url'] === 'string' && body['url'].length <= 2000
        ? convertToFeed(body['url'])
        : undefined;
    return found
      ? { ok: true, value: found }
      : { ok: false, errors: ['url: not an address a feed can be found for.'] };
  }
  const news = body['google_news'];
  const n = isObject(news) ? news : undefined;
  const strings = n
    ? Object.fromEntries(
        Object.entries(n).filter(([, v]) => typeof v === 'string'),
      )
    : {};
  const found = n ? googleNewsFeed(strings) : undefined;
  return found
    ? { ok: true, value: found }
    : {
        ok: false,
        errors: [
          `google_news: {query} or {topic: ${GOOGLE_NEWS_TOPICS.map((t) => t.id).join('|')}}, with an optional two-letter language and region.`,
        ],
      };
}

/**
 * `POST /api/feeds/conversions` {url} or {google_news: {query | topic,
 * language?, region?}}: 200 with the feed found (`feed_url`, `platform`,
 * `title`). Nothing is kept or followed. 400 for something no feed can be
 * found for, 415 for a body that is not JSON, 401/403 when not signed in or
 * cross-site.
 */
export function createFeedConversions(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: signedIn(resolver) }).on('POST', {
    input: parseConversion,
    body: {
      notObject: 'The body must be a JSON object.',
      invalid: 'No feed can be found for that.',
    },
    headers: { 'Cache-Control': 'no-store' },
    handle: ({ input }) => input,
  });
}

/** The feed-conversions controller bound to the production resolver. */
export const feedConversions = createFeedConversions();

/** `GET /api/news/topics`: the Google News topics, as one page. 401 when not signed in. */
export function createNewsTopics(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: signedIn(resolver), origin }).on('GET', {
    list: true,
    headers: { 'Cache-Control': 'private, max-age=86400' },
    handle: () => ({
      items: GOOGLE_NEWS_TOPICS.map(({ id, name }) => ({ id, name })),
    }),
  });
}

/** The news-topics controller bound to the production resolver. */
export const newsTopics = createNewsTopics();

/** The statuses a recommendation goes through. */
const RECOMMENDATION_STATUSES = ['pending', 'approved', 'declined'] as const;

/** A recommendation on the wire. */
type RecommendationStatus = (typeof RECOMMENDATION_STATUSES)[number];

export interface RecommendationResource {
  readonly id: string;
  readonly url: string;
  readonly title?: string;
  readonly description: string;
  readonly status: RecommendationStatus;
  readonly created_at?: string;
  readonly decided_at?: string;
}

/** The API's view of a recommendation. */
export function recommendationResource(
  r: FeedRecommendation,
): RecommendationResource {
  const at = r.created_at ? rfc3339(r.created_at) : undefined;
  const decided = r.decided_at ? rfc3339(r.decided_at) : undefined;
  return {
    id: String(r.id),
    url: r.url,
    ...(r.title ? { title: r.title } : {}),
    description: r.description,
    status: r.status,
    ...(at ? { created_at: at } : {}),
    ...(decided ? { decided_at: decided } : {}),
  };
}

/** The setting that names the curators, which no binding declares. */
const CURATOR_ENV = z.object({ CURATOR_EMAILS: z.string().optional() });

/** Whether this person may approve and decline recommendations. */
export function isCurator(user: Pick<User, 'email'>): boolean {
  const configured = CURATOR_ENV.safeParse(runtime.env());
  const listed = (
    configured.success ? (configured.data.CURATOR_EMAILS ?? '') : ''
  )
    .split(',')
    .map((event) => event.trim().toLowerCase())
    .filter(Boolean);
  return listed.includes(user.email.toLowerCase());
}

/** Check a recommendation: an `http(s)` `url`, an optional `title`, a `description`. */
export function parseRecommendation(
  body: Readonly<Record<string, unknown>>,
):
  | { ok: true; value: { url: string; title?: string; description: string } }
  | { ok: false; errors: string[] } {
  const url = body['url'];
  const title = body['title'];
  const description = body['description'];
  const address =
    typeof url === 'string' &&
    PARSE_RECOMMENDATION_PATTERN.test(url) &&
    url.length <= 2000
      ? url
      : undefined;
  const titleBad =
    title !== undefined && (typeof title !== 'string' || title.length > 200);
  const reason =
    typeof description === 'string' &&
    description.trim() !== '' &&
    description.length <= 1000
      ? description.trim()
      : undefined;
  const errors = [
    ...Object.keys(body)
      .filter((k) => !['url', 'title', 'description'].includes(k))
      .map((k) => `${k}: not a member of this request.`),
    ...(address === undefined ? ['url: an http(s) address.'] : []),
    ...(titleBad ? ['title: at most 200 characters.'] : []),
    ...(reason === undefined
      ? ['description: from 1 to 1000 characters.']
      : []),
  ];
  return errors.length > 0 || address === undefined || reason === undefined
    ? { ok: false, errors }
    : {
        ok: true,
        value: {
          url: address,
          ...(typeof title === 'string' && title.trim()
            ? { title: title.trim() }
            : {}),
          description: reason,
        },
      };
}

/**
 * Check a curator's decision: `status` is `approved` or `declined`, and nothing
 * else is sent.
 */
const parseDecision: Parse<'approved' | 'declined'> = (body) => {
  const status = body['status'];
  const extra = Object.keys(body).filter((k) => k !== 'status');
  if (status !== 'approved' && status !== 'declined') {
    return {
      ok: false,
      errors: ['status: approved or declined, and nothing else.'],
    };
  }
  if (extra.length > 0) {
    return {
      ok: false,
      errors: ['status: approved or declined, and nothing else.'],
    };
  }
  return { ok: true, value: status };
};

/**
 * `GET /api/feeds/recommendations?status`: recommended feeds, `approved` by
 * default (the newest approved is the feed of the day); a curator may list
 * `pending` and `declined` ones. 400 for a bad status, 403 for a status only
 * curators see.
 *
 * `POST /api/feeds/recommendations` {url, title?, description}: put a feed
 * forward; it waits for a curator. 201 with it and its `Location`. 400 for a
 * bad body, 415 for one that is not JSON.
 *
 * Both answer 401/403 when not signed in or cross-site.
 */
export function createRecommendationsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<User>({
    auth: { authenticate: async (request) => sessionUser(request, resolver) },
    origin,
  })
    .on('GET', {
      list: true,
      headers: PERSONAL,
      view: recommendationResource,
      handle: async ({ caller: user, request }) => {
        const p = params(request, ['status']);
        const status = p.get('status') ?? 'approved';
        if (!isMember(RECOMMENDATION_STATUSES, status)) {
          throw ApiError.badRequest('The request is not valid.', [
            'status: pending, approved or declined.',
          ]);
        }
        if (status !== 'approved' && !isCurator(user)) {
          throw ApiError.forbidden('Only a curator sees those.');
        }
        return {
          items: await new Repository(getDatabase()).listRecommendations(
            status,
          ),
        };
      },
    })
    .on('POST', {
      input: parseRecommendation,
      body: {
        notObject: 'The body must be a JSON object.',
        invalid: 'The recommendation is not valid.',
      },
      created: true,
      location: (r) => `/api/feeds/recommendations/${r.id}`,
      headers: { 'Cache-Control': 'no-store' },
      view: recommendationResource,
      handle: async ({ input, caller: user }) =>
        new Repository(getDatabase()).addRecommendation(user.id, input),
    });
}

/** The recommendations controller bound to the production resolver. */
export const recommendationsCollection = createRecommendationsCollection();

/**
 * `PATCH /api/feeds/recommendations/:id` {status: approved | declined}: a
 * curator decides on a recommendation. 200 with it. 400 for a bad body, 403
 * for someone who is not a curator, 404 when there is no such recommendation,
 * 415 for a body that is not JSON, 401 when not signed in.
 */
export function createRecommendationItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<User>({
    // A curator is checked before the body is read, as it always was.
    auth: {
      authenticate: async (request) => {
        const user = await sessionUser(request, resolver);
        if (!isCurator(user)) {
          throw ApiError.forbidden(
            'Only a curator decides on recommendations.',
          );
        }
        return user;
      },
    },
  }).on('PATCH', {
    input: parseDecision,
    body: {
      notObject: 'The body must be a JSON object.',
      invalid: 'The change is not valid.',
      mediaTypes: ['application/merge-patch+json'],
    },
    missing: 'recommendation',
    headers: { 'Cache-Control': 'no-store' },
    view: recommendationResource,
    handle: async ({ input: status, request }) => {
      const id = parseFeedId(idOf(request));
      return id === undefined
        ? undefined
        : new Repository(getDatabase()).decideRecommendation(id, status);
    },
  });
}

/** The recommendation-item controller bound to the production resolver. */
export const recommendationItem = createRecommendationItem();
