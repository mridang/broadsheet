/**
 * @packageDocumentation
 *
 * The feed API as REST resources over `@/lib/api`: following a feed, removing
 * one, and refreshing them all. The route files only mount these. Each runs as
 * the signed-in person: the caller's id is resolved from the request through a
 * {@link CurrentUserResolver} (`liveUid`), and a request from another site or
 * with no live session is refused before any handler runs. Each API is a
 * factory defaulting to the production {@link requestCookieResolver} and the
 * production {@link FeedScraper}, so a test can inject fakes for either.
 */

import {
  feedResource,
  rfc3339,
  parseFeedChanges,
  parseFeedId,
  parseFeedInput,
} from '@/domain/api/feed-resource';
import { Api, ApiError } from '@/lib/api';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { jsonObjectOf } from '@/lib/endpoint';
import { appOrigins, runtime } from '@/lib/cloudflare';
import { bodies } from '@/utils/body';
import { dataServices, services } from '@/domain/services';
import { discoverFeed, refreshSource } from '@/domain/scraping/index';
import { getDatabase } from '@/domain/db/client';
import { buildOpml, OPML_TYPE, parseOpml } from '@/domain/api/opml';
import { IMPORT_CHUNK, MAX_IMPORT_FEEDS } from '@/domain/modules/imports';

import type { Data } from '@/domain/services';
import type { Parsed } from '@/lib/endpoint';
import type { Slice } from '@/lib/api';
import type { OpmlEntry, OpmlFeed } from '@/domain/api/opml';
import type { ImportSummary } from '@/domain/modules/imports';
import type { ClassifierCounts } from '@/domain/modules/classifier';
import type {
  Feed,
  FeedChanges,
  FeedStatistics,
} from '@/domain/modules/subscriptions';
import type { Section } from '@/domain/modules/headings';
import type { CurrentUserResolver } from '@/domain/api/auth';

/**
 * The scraper calls the feed API makes: discovering the feed at an address, and
 * fetching a feed's source. A factory takes a fake of it, so a test runs the
 * handlers without the network.
 */
export interface FeedScraper {
  readonly discoverFeed: typeof discoverFeed;
  readonly refreshSource: typeof refreshSource;
}

/** The scraper the feed API runs in production. */
export const feedScraper: FeedScraper = { discoverFeed, refreshSource };

/** The public origin a request's absolute links are built on. */
const origin = (request: Request) => appOrigins.of(request);

/** The person's feeds with their sections, for the list and its OPML form. */
interface FeedList {
  readonly feeds: readonly Feed[];
  readonly sections: readonly Section[];
}

/** Whether the client asked for OPML ahead of JSON. */
export function wantsOpml(request: Request): boolean {
  const ranges = (request.headers.get('accept') ?? '')
    .split(',')
    .map((part) => part.trim().toLowerCase());
  const rank = (type: string): number => {
    const index = ranges.findIndex((a) => a.split(';', 1)[0]?.trim() === type);
    return index === -1 ? Infinity : index;
  };
  return rank(OPML_TYPE) < rank('application/json');
}

/** The feeds as an OPML download, folders being the sections. */
function opmlResponse({ feeds, sections }: FeedList): Response {
  const xml = buildOpml(
    'Broadsheet feeds',
    feeds.flatMap((f) => {
      const entry = {
        url: f.url,
        title: f.title ?? f.url,
        ...(f.site_url ? { site_url: f.site_url } : {}),
      };
      return f.section_ids.length > 0
        ? f.section_ids.map((id): OpmlEntry => ({ ...entry, section_id: id }))
        : [{ ...entry, section_id: null }];
    }),
    sections,
  );
  return new Response(xml, {
    headers: {
      'Content-Type': `${OPML_TYPE}; charset=utf-8`,
      'Content-Disposition': `attachment; filename="broadsheet-${new Date().toISOString().slice(0, 10)}.opml"`,
      'Cache-Control': 'private, no-store',
      Vary: 'Accept',
    },
  });
}

/** The caller is the signed-in person, whose id is a number. */
function personal(resolver: CurrentUserResolver) {
  return {
    authenticate: async (request: Request) => liveUid(request, resolver),
  };
}

/**
 * `GET /api/feeds`: the person's feeds as a cursor page of JSON, or as an OPML
 * file when the request sends `Accept: text/x-opml` (sections become folders).
 *
 * `POST /api/feeds`: follow a feed. 201 with the new feed and its `Location`
 * (its first edition is fetched in the background), 200 with the existing feed
 * when the person already follows that address, 400 for a body that is not a
 * valid feed, 401/403 when not signed in or cross-site, 415 for a non-JSON body.
 */
export function createFeedsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  scraper: FeedScraper = feedScraper,
) {
  return new Api<number>({ auth: personal(resolver), origin })
    .on('GET', {
      list: true,
      handle: async ({
        request,
        caller,
        page,
      }): Promise<Response | Slice<Feed>> => {
        const repo = services();
        const [feeds, sections] = await Promise.all([
          repo.models.feeds.listFeeds(caller),
          repo.headings.listSections(caller),
        ]);
        if (wantsOpml(request)) {
          return opmlResponse({ feeds, sections });
        }
        return page.slice(
          feeds.toSorted((a, b) => a.id - b.id),
          (f) => ({ key: String(f.id), id: String(f.id) }),
          (a, b) => Number(a.id) - Number(b.id),
        );
      },
      view: (item) => (item instanceof Response ? item : feedResource(item)),
      headers: { Vary: 'Accept', 'Cache-Control': 'private, no-cache' },
    })
    .on('POST', {
      input: checkFollow,
      body: {
        notObject: 'The feed must be a JSON object.',
        invalid: 'The feed is not valid.',
      },
      handle: async ({ input: { url }, caller }) => {
        const db = getDatabase();
        const repo = dataServices(db);
        const typed = await repo.models.feeds.getFeedByUrl(caller, url);
        if (typed) {
          return { feed: typed, created: false };
        }
        const found = await scraper.discoverFeed(url);
        if (!found) {
          throw ApiError.badRequest('The feed could not be added.', [
            'url: no feed was found at this address.',
          ]);
        }
        const existing = await repo.models.feeds.getFeedByUrl(caller, found);
        if (existing) {
          return { feed: existing, created: false };
        }
        const feed = await repo.models.feeds.addFeed(caller, found);
        if (!feed) {
          throw ApiError.badRequest('The feed could not be added.');
        }
        runtime.runInBackground(
          scraper
            .refreshSource(db, runtime.env(), sourceOf(feed))
            .catch(() => undefined),
        );
        return { feed, created: true };
      },
      created: ({ created: isNew }) => isNew,
      location: ({ feed }) => `/api/feeds/${feed.id}`,
      view: ({ feed }) => feedResource(feed),
      headers: { 'Cache-Control': 'private, no-cache' },
    });
}

/** The feed-collection controller bound to the production resolver. */
export const feedsCollection = createFeedsCollection();

/** Check the body of `POST /api/feeds`: the address to follow. */
function checkFollow(
  body: Readonly<Record<string, unknown>>,
): Parsed<{ readonly url: string }> {
  const check = parseFeedInput(body);
  return check.ok ? { ok: true, value: { url: check.url } } : check;
}

/** Check the body of `PATCH /api/feeds/:id`: the change to a feed. */
function checkChanges(
  body: Readonly<Record<string, unknown>>,
): Parsed<FeedChanges> {
  const check = parseFeedChanges(body);
  return check.ok ? { ok: true, value: check.changes } : check;
}

/**
 * `PATCH /api/feeds/:id`: rename, mute (for good or `muted_until` a time),
 * reorder, give an icon or auto mark-read days, or file the feed under one
 * section (`section_id`) or several (`section_ids`). 200 with the feed, 400
 * for a body that is not a valid change or names a section that is not the
 * person's, 415 for a non-JSON body.
 *
 * `DELETE /api/feeds/:id`: stop following the feed. 204.
 *
 * Both answer 404 when there is no such feed (or the id cannot name one), and
 * 401/403 when not signed in or cross-site.
 */
export function createFeedItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  scraper: FeedScraper = feedScraper,
) {
  return new Api<number>({ auth: personal(resolver), origin })
    .on('PATCH', {
      input: checkChanges,
      body: {
        notObject: 'The change must be a JSON object.',
        invalid: 'The change is not valid.',
      },
      handle: async ({
        input: requested,
        request,
        caller,
      }): Promise<Feed | undefined> => {
        const id = parseFeedId(idOf(request));
        if (id === undefined) {
          return undefined;
        }
        const repo = services();
        if (!(await repo.models.feeds.getFeed(caller, id))) {
          return undefined;
        }
        await checkSections(repo, caller, requested);
        if (requested.url === undefined) {
          return repo.models.feeds.updateFeed(caller, id, requested);
        }
        const current = await repo.models.feeds.getFeed(caller, id);
        if (!current) {
          return undefined;
        }
        const address =
          requested.url === current.url
            ? requested.url
            : await scraper.discoverFeed(requested.url);
        if (!address) {
          throw ApiError.badRequest('The change is not valid.', [
            'url: no feed was found at this address.',
          ]);
        }
        const changes = { ...requested, url: address };
        const taken = await repo.models.feeds.getFeedByUrl(caller, address);
        if (taken && taken.id !== id) {
          throw new ApiError(
            409,
            '/problems/conflict',
            'Conflict',
            'The person already follows a feed at that address.',
            { errors: ['url: already followed.'] },
          );
        }
        if (address === current.url) {
          const rest = { ...changes };
          Reflect.deleteProperty(rest, 'url');
          return repo.models.feeds.updateFeed(caller, id, rest);
        }
        const updated = await repo.models.feeds.updateFeed(caller, id, changes);
        if (updated) {
          runtime.runInBackground(
            scraper
              .refreshSource(getDatabase(), runtime.env(), sourceOf(updated))
              .catch(() => undefined),
          );
        }
        return updated;
      },
      missing: 'feed',
      view: feedResource,
      headers: { 'Cache-Control': 'no-store' },
    })
    .on('DELETE', {
      handle: async ({ request, caller }) => {
        const id = parseFeedId(idOf(request));
        if (
          id === undefined ||
          !(await services().subscriptions.removeFeed(caller, id))
        ) {
          throw ApiError.notFound('feed');
        }
      },
    });
}

/** The feed-item controller bound to the production resolver. */
export const feedItem = createFeedItem();

/**
 * Refuse a change that files a feed under a section that is not the
 * person's, naming the member that did.
 */
async function checkSections(
  repo: Data,
  uid: number,
  changes: FeedChanges,
): Promise<void> {
  const sections = await repo.headings.listSections(uid);
  const mine = new Set(sections.map((s) => s.id));
  if (typeof changes.section_id === 'number' && !mine.has(changes.section_id)) {
    throw ApiError.badRequest('The change is not valid.', [
      'section_id: no such section.',
    ]);
  }
  if (changes.section_ids?.some((s) => !mine.has(s))) {
    throw ApiError.badRequest('The change is not valid.', [
      'section_ids: no such section.',
    ]);
  }
}

/** The trailing path segment of `/api/feeds/:id`. */
export function idOf(request: Request): string {
  const segments = new URL(request.url).pathname.split('/');
  return segments.at(-1) ?? '';
}

/** The source a feed reads from, as the scraper fetches it. */
function sourceOf(feed: Pick<Feed, 'source_id' | 'url'>) {
  return { id: feed.source_id, url: feed.url };
}

/**
 * `POST /api/feeds/refreshes`: fetch every feed the person follows again now.
 * 200 with how many feeds there were and how many refreshed or failed,
 * 401/403 when not signed in or cross-site. A refresh is not stored, so the
 * result is the response (hence 200, not 201).
 */
export function createFeedRefreshes(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  scraper: FeedScraper = feedScraper,
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    handle: async ({ caller }) => {
      const db = getDatabase();
      const env = runtime.env();
      const feeds = await dataServices(db).models.feeds.listFeeds(caller);
      const outcomes = await Promise.all(
        feeds.map(async (feed) =>
          scraper
            .refreshSource(db, env, sourceOf(feed))
            .then((result) => result.ok)
            .catch(() => false),
        ),
      );
      const refreshed = outcomes.filter(Boolean).length;
      return {
        feeds: feeds.length,
        refreshed,
        failed: feeds.length - refreshed,
      };
    },
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** The feed-refreshes controller bound to the production resolver. */
export const feedRefreshes = createFeedRefreshes();

/** The id in a `/api/feeds/:id/statistics` path, or undefined. */
function statisticsId(request: Request): number | undefined {
  const segments = new URL(request.url).pathname.split('/');
  return parseFeedId(segments.at(-2) ?? '');
}

/**
 * `GET /api/feeds/:id/statistics`: how the feed's source is doing: last fetch,
 * last error, failures in a row and stories per day. 404 when there is no such
 * feed, 401/403 when not signed in or cross-site.
 */
export function createFeedStatistics(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('GET', {
    handle: async ({ request, caller }) => {
      const id = statisticsId(request);
      return id === undefined
        ? undefined
        : countedStatistics(services(), caller, id);
    },
    missing: 'feed',
    view: statisticsResource,
    headers: { 'Cache-Control': 'private, no-cache' },
  });
}

/** The statistics controller bound to the production resolver. */
export const feedStatistics = createFeedStatistics();

/** A feed's statistics with its unread stories counted by verdict. */
export type CountedStatistics = FeedStatistics & {
  readonly classifier_counts: ClassifierCounts;
};

/** The statistics of one of the person's feeds with its classifier counts. */
async function countedStatistics(
  repo: Data,
  uid: number,
  id: number,
): Promise<CountedStatistics | undefined> {
  const [feed, stats] = await Promise.all([
    repo.models.feeds.getFeed(uid, id),
    repo.models.feeds.feedStatistics(uid, id),
  ]);
  if (!feed || !stats) {
    return undefined;
  }
  return {
    ...stats,
    classifier_counts: await repo.countFeedVerdicts.count(uid, feed),
  };
}

/** The API's view of {@link CountedStatistics}; absent members are unknown. */
export function statisticsResource(stats: CountedStatistics) {
  const lastLoad = stats.fetch_history[0]?.duration_ms;
  const fetched = stats.last_fetched_at
    ? rfc3339(stats.last_fetched_at)
    : undefined;
  return {
    ...(fetched ? { last_fetched_at: fetched } : {}),
    ...(stats.last_error ? { last_error: stats.last_error } : {}),
    fail_count: stats.fail_count,
    ...(stats.update_minutes === null
      ? {}
      : { update_minutes: stats.update_minutes }),
    subscribers: stats.subscribers,
    active_subscribers: stats.active_subscribers,
    story_count: stats.story_count,
    stories_last_month: stats.stories_last_month,
    average_stories_per_month: stats.average_stories_per_month,
    stories_per_day: stats.stories_per_day,
    stories_per_month: stats.stories_per_month,
    stories_per_weekday: stats.stories_per_weekday,
    stories_per_hour: stats.stories_per_hour,
    ...(stats.next_fetch_at
      ? { next_fetch_at: rfc3339(stats.next_fetch_at) }
      : {}),
    archive_count: stats.archive_count,
    classifier_counts: stats.classifier_counts,
    ...(lastLoad === undefined || lastLoad === null
      ? {}
      : { last_load_time_ms: lastLoad }),
    fetch_history: stats.fetch_history.map((h) => {
      const fetchedAt = h.fetched_at ? rfc3339(h.fetched_at) : undefined;
      return {
        ...(fetchedAt ? { fetched_at: fetchedAt } : {}),
        ok: h.ok,
        ...(h.message ? { message: h.message } : {}),
        ...(h.duration_ms === null ? {} : { duration_ms: h.duration_ms }),
      };
    }),
  };
}

/** Largest OPML upload accepted, in bytes. */
export const MAX_OPML_BYTES = 1024 * 1024;

/** What an import request names: OPML text or topic ids. */
type ImportInput =
  | { readonly kind: 'opml'; readonly feeds: readonly OpmlFeed[] }
  | { readonly kind: 'topics'; readonly feeds: readonly OpmlFeed[] };

/** The feeds a request body asks to import, or the problem thrown. */
async function decodeImport(request: Request): Promise<ImportInput> {
  const [essence = ''] = (request.headers.get('content-type') ?? '').split(';');
  const type = essence.trim().toLowerCase();
  if (type === 'application/json') {
    const body = await jsonObjectOf(request, {
      notObject: 'The import must be a JSON object.',
    });
    const ids = body['topic_ids'];
    if (
      !Array.isArray(ids) ||
      ids.length === 0 ||
      ids.length > 50 ||
      !ids.every((id) => typeof id === 'string')
    ) {
      throw ApiError.badRequest('The import is not valid.', [
        'topic_ids: required, a list of 1 to 50 topic ids.',
      ]);
    }
    const unknown = ids.filter((id: string) => !services().topics.byId(id));
    if (unknown.length > 0) {
      throw ApiError.badRequest('The import is not valid.', [
        `topic_ids: no such topic: ${unknown.slice(0, 5).join(', ')}.`,
      ]);
    }
    const feeds = ids.flatMap((id: string) => {
      const topic = services().topics.byId(id)!;
      return topic.feeds.map((f) => ({
        url: f.url,
        title: f.title,
        sections: [topic.name],
      }));
    });
    return { kind: 'topics', feeds };
  }
  if (!['text/x-opml', 'text/xml', 'application/xml'].includes(type)) {
    throw ApiError.unsupportedMediaType(
      'application/json, text/x-opml, text/xml or application/xml',
    );
  }
  const text = await bodies.text(request, MAX_OPML_BYTES);
  if (text.kind === 'too-large') {
    throw new ApiError(
      413,
      '/problems/payload-too-large',
      'Payload too large',
      `The OPML file must be at most ${MAX_OPML_BYTES / 1024} KiB.`,
    );
  }
  if (text.kind !== 'ok') {
    throw ApiError.badRequest('The OPML file is not valid UTF-8.');
  }
  const parsed = parseOpml(text.text);
  if (!parsed.ok) {
    throw ApiError.badRequest('The OPML file is not valid.', parsed.errors);
  }
  if (parsed.feeds.length > MAX_IMPORT_FEEDS) {
    throw ApiError.badRequest('The OPML file has too many feeds.', [
      `body: at most ${MAX_IMPORT_FEEDS} feeds.`,
    ]);
  }
  return { kind: 'opml', feeds: parsed.feeds };
}

/** How many newly followed feeds are fetched straight away. */
const FIRST_FETCHES = 10;

/** Where an import's progress is watched. */
const importPath = (id: string): string => `/api/feeds/imports/${id}`;

/**
 * `POST /api/feeds/imports`: follow many feeds at once, from an OPML file
 * (`text/x-opml`, `text/xml` or `application/xml`, at most 1 MiB and 500 feeds;
 * folders become sections) or from `{topic_ids}` as JSON. 201 with `Location`
 * (the feeds) and a summary of what was added, skipped and rejected; for a
 * file of more than {@link IMPORT_CHUNK} feeds, 202 with `Location` (the
 * import) and its progress, as the feeds are followed in a Workflow. 400 for
 * input that is not valid, 413 for an oversized file, 415 for another type.
 */
export function createFeedImports(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  scraper: FeedScraper = feedScraper,
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    handle: async ({ request, caller }): Promise<Response | ImportSummary> => {
      const input = await decodeImport(request);
      const db = getDatabase();
      const env = runtime.env();
      if (input.kind === 'opml' && input.feeds.length > IMPORT_CHUNK) {
        const runs = services().imports;
        const run = await runs.start(caller, input.feeds.length);
        try {
          await env.FEED_IMPORTS.create({
            id: run.id,
            params: { id: run.id, user: caller, feeds: input.feeds },
          });
        } catch (error) {
          await runs.finish(run.id, 'failed');
          throw error;
        }
        return Response.json(run, {
          status: 202,
          headers: {
            Location: `${appOrigins.of(request)}${importPath(run.id)}`,
            'Cache-Control': 'no-store',
          },
        });
      }
      const summary = await services().importFeeds.run(caller, input.feeds);
      // eslint-disable-next-line functional/no-loop-statements -- each feed starts its own background refresh in turn; nothing is collected
      for (const feed of summary.feeds.slice(0, FIRST_FETCHES)) {
        runtime.runInBackground(
          scraper.refreshSource(db, env, sourceOf(feed)).catch(() => undefined),
        );
      }
      return summary;
    },
    created: true,
    location: () => '/api/feeds',
    view: (item) =>
      item instanceof Response
        ? item
        : {
            added: item.added,
            skipped: item.skipped,
            sections_added: item.sections_added,
            rejected: item.rejected,
          },
    headers: { 'Cache-Control': 'no-store' },
  });
}

/**
 * `GET /api/feeds/imports/:id`: how far one of the person's imports got and
 * what it did so far; `status` turns `complete` (or `failed`) when it is done.
 * 404 when there is no such import, 401/403 when not signed in or cross-site.
 */
export function createFeedImportItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('GET', {
    handle: async ({ request, caller }) => {
      const id = new URL(request.url).pathname.split('/').at(-1) ?? '';
      return services().imports.get(caller, id);
    },
    missing: 'import',
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** The import progress controller bound to the production resolver. */
export const feedImportItem = createFeedImportItem();

/** The imports controller bound to the production resolver. */
export const feedImports = createFeedImports();

/**
 * `POST /api/feeds/:id/refreshes`: fetch one feed again now, forgetting its
 * failures first, as the way out of a broken feed. 200 with its statistics
 * once the fetch worked, 502 when it failed again (the statistics say why),
 * 404 when there is no such feed.
 */
export function createFeedRetries(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  scraper: FeedScraper = feedScraper,
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    handle: async ({
      request,
      caller,
    }): Promise<CountedStatistics | undefined> => {
      const id = statisticsId(request);
      const repo = services();
      const feed =
        id === undefined
          ? undefined
          : await repo.models.feeds.getFeed(caller, id);
      if (!feed) {
        return undefined;
      }
      await repo.sources.clearFailures(feed.source_id);
      const outcome = await scraper.refreshSource(
        getDatabase(),
        runtime.env(),
        sourceOf(feed),
      );
      const stats = await countedStatistics(repo, caller, feed.id);
      if (!outcome.ok || !stats) {
        throw new ApiError(
          502,
          '/problems/upstream-failed',
          'Bad gateway',
          `The feed could not be fetched: ${stats?.last_error ?? 'unknown error'}`,
        );
      }
      return stats;
    },
    missing: 'feed',
    view: statisticsResource,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** The retry controller bound to the production resolver. */
export const feedRetries = createFeedRetries();

/** Most feeds one move or removal may name. */
const MAX_BATCH = 500;

/** A checked list of feed ids from the member `feed_ids` of a body. */
function feedIdsOf(body: Readonly<Record<string, unknown>>): number[] | string {
  const raw = body['feed_ids'];
  const ids = Array.isArray(raw)
    ? raw.map((r) => (typeof r === 'string' ? parseFeedId(r) : undefined))
    : undefined;
  const inRange =
    ids !== undefined && ids.length > 0 && ids.length <= MAX_BATCH;
  return inRange && ids.every((id) => id !== undefined)
    ? ids
    : `feed_ids: a list of 1 to ${MAX_BATCH} feed ids.`;
}

/** What a move asks: these feeds, under this section (null for none). */
interface FeedMove {
  readonly feed_ids: readonly number[];
  readonly section_id: number | null;
}

/** Check the body of `POST /api/feeds/moves`. */
function checkMove(body: Readonly<Record<string, unknown>>): Parsed<FeedMove> {
  const ids = feedIdsOf(body);
  const raw = body['section_id'];
  const section = typeof raw === 'string' ? parseFeedId(raw) : undefined;
  const errors = [
    ...Object.keys(body)
      .filter((key) => key !== 'feed_ids' && key !== 'section_id')
      .map((key) => `${key}: not a member of a move.`),
    ...(typeof ids === 'string' ? [ids] : []),
    ...(raw !== null && section === undefined
      ? ['section_id: a section id, or null for none.']
      : []),
  ];
  if (errors.length > 0 || typeof ids === 'string') {
    return { ok: false, errors };
  }
  return { ok: true, value: { feed_ids: ids, section_id: section ?? null } };
}

/**
 * `POST /api/feeds/moves` {feed_ids, section_id}: file several feeds under one
 * section (null for none) at once, as NewsBlur moves a selection of feeds into
 * a folder. Their other sections stay. 200 with how many moved (ids that are
 * not the person's are skipped), 400 for a body that is not a valid move or a
 * section that is not theirs, 415 for a non-JSON body, 401/403 when not signed
 * in or cross-site. A move is not stored, so the result is the response.
 */
export function createFeedMoves(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    input: checkMove,
    body: {
      notObject: 'The move must be a JSON object.',
      invalid: 'The move is not valid.',
    },
    handle: async ({ input, caller }) => {
      const repo = services();
      await checkSections(repo, caller, { section_id: input.section_id });
      return {
        moved: await repo.models.feeds.moveFeeds(
          caller,
          input.feed_ids,
          input.section_id,
        ),
      };
    },
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** The feed-moves controller bound to the production resolver. */
export const feedMoves = createFeedMoves();

/** Check the body of `POST /api/feeds/removals`: a list of feed ids and nothing else. */
function checkRemoval(
  body: Readonly<Record<string, unknown>>,
): Parsed<readonly number[]> {
  const extra = Object.keys(body)
    .filter((key) => key !== 'feed_ids')
    .map((key) => `${key}: not a member of a removal.`);
  const ids = feedIdsOf(body);
  if (extra.length > 0 || typeof ids === 'string') {
    return {
      ok: false,
      errors: [...extra, ...(typeof ids === 'string' ? [ids] : [])],
    };
  }
  return { ok: true, value: ids };
}

/**
 * `POST /api/feeds/removals` {feed_ids}: stop following several feeds at once.
 * 200 with how many there were to remove (ids that are not the person's are
 * skipped), 400 for a body that is not a valid list, 415 for a non-JSON body,
 * 401/403 when not signed in or cross-site.
 */
export function createFeedRemovals(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: personal(resolver), origin }).on('POST', {
    input: checkRemoval,
    body: {
      notObject: 'The removal must be a JSON object.',
      invalid: 'The removal is not valid.',
    },
    handle: async ({ input, caller }) => ({
      removed: await services().subscriptions.removeFeeds(caller, input),
    }),
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** The feed-removals controller bound to the production resolver. */
export const feedRemovals = createFeedRemovals();
