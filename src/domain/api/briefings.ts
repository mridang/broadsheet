/**
 * @packageDocumentation
 *
 * The briefing API as controllers over the `lib/api` framework: listing the
 * signed-in person's briefings, reading one, and asking for one now (for the
 * slot of their day they are in), all from their default edition (`self`).
 */

import {
  briefingResource,
  parseBriefingQuery,
} from '@/domain/api/briefing-resource';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/domain/api/feeds';
import { parseBriefedStories } from '@/domain/briefing';
import {
  currentSlot,
  localTime,
  writeScheduledBriefing,
} from '@/domain/briefings';
import { getDatabase } from '@/domain/db/client';
import { Repository } from '@/domain/repository';
import { Api, ApiError } from '@/lib/api';
import { appOrigins, runtime } from '@/lib/cloudflare';
import type { Article, StoredBriefing } from '@/domain/repository';
import type { Written } from '@/domain/briefings';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type { BriefingQuery } from '@/domain/api/briefing-resource';

/** Writes a person's briefing for the slot they are in now. */
export type BriefingWriter = (userId: number) => Promise<Written>;

/** The production writer: Workers AI and D1 from the Worker's bindings. */
const writeNow: BriefingWriter = async (userId) => {
  const db = getDatabase();
  const now = new Date();
  const { timezone } = await new Repository(db).getPreferences(userId);
  return writeScheduledBriefing(
    db,
    runtime.env(),
    userId,
    currentSlot(now, timezone),
    localTime(now, timezone).date,
    now,
  );
};

/** A briefing with the articles it covers and which the person read. */
interface Shown {
  readonly briefing: StoredBriefing;
  readonly articles: ReadonlyMap<number, Article>;
  readonly read: ReadonlySet<number>;
}

/** What the API shows of these briefings, for the person `uid`. */
async function show(
  repo: Repository,
  uid: number,
  list: readonly StoredBriefing[],
): Promise<Shown[]> {
  const ids = list.flatMap((b) =>
    parseBriefedStories(b.stories).map((s) => s.id),
  );
  const [rows, reads] = await Promise.all([
    repo.articlesByIds(ids),
    repo.readState(uid),
  ]);
  const articles = new Map(rows.map((a) => [a.id, a]));
  return list.map((briefing) => ({ briefing, articles, read: reads.ids }));
}

/** What a POST answers with: the briefing written, and whether it replaced one. */
interface Posted {
  readonly shown: Shown;
  readonly replaced: boolean;
}

/** One page of briefings, and the position the next one starts after. */
interface BriefingPage {
  readonly items: readonly Shown[];
  readonly next?: { readonly key: string; readonly id: string };
}

/** Ask the repository for one more than a page, to know if more follow. */
async function pageOf(
  repo: Repository,
  userId: number,
  query: BriefingQuery,
): Promise<{ items: StoredBriefing[]; last?: StoredBriefing }> {
  const rows = await repo.listBriefings(userId, query.limit + 1, query.before);
  const items = rows.slice(0, query.limit);
  return rows.length > query.limit ? { items, last: items.at(-1) } : { items };
}

/** Decode a list query, or refuse it. */
const decodeQuery = (request: Request): BriefingQuery => {
  const input = parseBriefingQuery(new URL(request.url).searchParams);
  if (!input.ok) {
    throw ApiError.badRequest('The list is not valid.', input.errors);
  }
  return input.query;
};

/** The cursor for the page after `last`. */
const after = (last?: StoredBriefing) =>
  last ? { key: String(last.id), id: String(last.id) } : undefined;

/** The path of one of the person's briefings. */
const briefingPath = (shown: Shown) =>
  `/api/editions/self/briefings/${shown.briefing.id}`;

/**
 * `GET /api/editions/self/briefings?cursor=&limit=`: the person's briefings,
 * newest first. 200 with `{self, next?, items}`, 400 for a bad parameter.
 *
 * `POST /api/editions/self/briefings`: write a briefing now, for the slot of
 * the person's day they are in. 201 with it and its `Location`, 200 when it
 * replaced that slot's briefing, 404 when too few stories qualify.
 *
 * Both answer 401 when not signed in; a cross-site POST is 403.
 */
export function createBriefingsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  write: BriefingWriter = writeNow,
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
    origin: (request) => appOrigins.of(request),
  })
    .on('GET', {
      list: true,
      headers: { 'Cache-Control': 'private, no-cache' },
      view: (shown: Shown) =>
        briefingResource(shown.briefing, shown.articles, shown.read),
      handle: async ({ caller: uid, request }): Promise<BriefingPage> => {
        const repo = new Repository(getDatabase());
        const { items, last } = await pageOf(repo, uid, decodeQuery(request));
        return { items: await show(repo, uid, items), next: after(last) };
      },
    })
    .on('POST', {
      created: (out: Posted) => !out.replaced,
      location: (out: Posted) => briefingPath(out.shown),
      view: (out: Posted) =>
        briefingResource(
          out.shown.briefing,
          out.shown.articles,
          out.shown.read,
        ),
      handle: async ({ caller: uid }) => {
        const { briefing, replaced } = await write(uid);
        const shows = briefing
          ? await show(new Repository(getDatabase()), uid, [briefing])
          : [];
        const [shown] = shows;
        if (!shown) {
          throw ApiError.notFound('stories for a briefing');
        }
        return { shown, replaced };
      },
    });
}

/** The briefing-collection controller bound to production. */
export const briefingsCollection = createBriefingsCollection();

/**
 * `GET /api/editions/self/briefings/:id`: one of the person's briefings. 200,
 * 404 when there is no such briefing of theirs, 401 when not signed in.
 */
export function createBriefingItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('GET', {
    missing: 'briefing',
    headers: { 'Cache-Control': 'private, no-cache' },
    view: (shown: Shown) =>
      briefingResource(shown.briefing, shown.articles, shown.read),
    handle: async ({ caller: uid, request }): Promise<Shown | undefined> => {
      const id = parseFeedId(idOf(request));
      if (id === undefined) {
        return undefined;
      }
      const repo = new Repository(getDatabase());
      const briefing = await repo.getBriefing(uid, id);
      if (!briefing) {
        return undefined;
      }
      const [shown] = await show(repo, uid, [briefing]);
      return shown;
    },
  });
}

/** The briefing-item controller bound to the production resolver. */
export const briefingItem = createBriefingItem();
