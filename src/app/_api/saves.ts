/**
 * @packageDocumentation
 *
 * Saved stories: the person's saves, listed by tag, added and removed. A save
 * is keyed by the article it keeps. Each runs as the signed-in person.
 */

import { Api, ApiError } from '@/lib/api';
import { jsonObjectOf } from '@/lib/endpoint';
import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/app/_api/feeds';
import { MAX_QUERY_LENGTH } from '@/domain/api/article-resource';
import { newestPage } from '@/app/_api/paging';
import {
  parseSaveInput,
  parseSaveTagInput,
  saveResource,
} from '@/domain/api/save-resource';
import { services } from '@/domain/services';
import { runtime } from '@/lib/cloudflare';
import type { SavedStory } from '@/domain/shared/shapes';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** The `Cache-Control` of a personal list or record. */
const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * The source of the feed a `feed_id` parameter names; a feed the person does
 * not follow is thrown as a 400.
 */
async function feedSource(
  raw: string | null,
  uid: number,
): Promise<number | undefined> {
  if (raw === null) {
    return undefined;
  }
  const id = parseFeedId(raw);
  const feed =
    id === undefined
      ? undefined
      : await services().models.feeds.getFeed(uid, id);
  if (!feed) {
    throw ApiError.badRequest('The feed is not one you follow.', [
      'feed_id: no such feed.',
    ]);
  }
  return feed.source_id;
}

/**
 * The body of a save, which may be left out: no body and no `Content-Type`
 * is a save with no tags.
 */
async function optionalObject(
  request: Request,
): Promise<Readonly<Record<string, unknown>>> {
  if (!request.headers.has('content-type') && !(await request.clone().text())) {
    return {};
  }
  return jsonObjectOf(request, {
    notObject: 'The save must be a JSON object.',
  });
}

/** The result of keeping a story: the saved story, and whether it was new. */
interface Kept {
  readonly story: SavedStory;
  readonly created: boolean;
}

/**
 * `GET /api/users/self/saves?q&tag&feed_id&limit&cursor`: the person's saved
 * stories, newest save first, only those with `tag` or from the feed
 * `feed_id` when given, and matching `q` (words, `author:` and `tag:`). 400 for a bad limit, cursor or too long a `q`, or a feed the person
 * does not follow, 401 when not signed in.
 */
export function createSavesCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  }).on('GET', {
    list: true,
    headers: NO_STORE,
    view: (item: SavedStory) => saveResource(item),
    handle: async ({ request, caller, page }) => {
      const query = new URL(request.url).searchParams;
      const q = (query.get('q') ?? '').trim();
      if (q.length > MAX_QUERY_LENGTH) {
        throw ApiError.badRequest('The search is too long.', ['q: too long.']);
      }
      const tag = query.get('tag') || undefined;
      const sourceId = await feedSource(query.get('feed_id'), caller.uid);
      const saves = await services().models.reading.listSaves(
        caller.uid,
        tag,
        sourceId,
        q,
      );
      return newestPage(
        saves,
        (s) => ({ key: s.saved_at ?? '', id: String(s.article.id) }),
        { after: page.after, limit: page.limit },
      );
    },
  });
}

/** The save-collection controller bound to the production resolver. */
export const savesCollection = createSavesCollection();

/**
 * `POST /api/users/self/saves/:article_id` {tags?, notes?, highlights?}: keep
 * the story. 201 with the save and its `Location`; 200 when it was saved
 * already (its tags now the ones sent, and its notes and highlights when
 * sent); 400 for a body that is not a valid save, 415 for a body that is not
 * JSON.
 *
 * `DELETE /api/users/self/saves/:article_id`: stop keeping it. 204.
 *
 * Both answer 404 when there is no such article or save, and 401/403 when not
 * signed in or cross-site.
 */
export function createSaveItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  })
    .on('POST', {
      missing: 'article',
      created: (out: Kept) => out.created,
      location: (out: Kept) =>
        `/api/users/self/saves/${saveResource(out.story).article_id}`,
      view: (out: Kept) => saveResource(out.story),
      handle: async ({ request, caller }): Promise<Kept | undefined> => {
        const input = parseSaveInput(await optionalObject(request));
        if (!input.ok) {
          throw ApiError.badRequest('The save is not valid.', input.errors);
        }
        const { tags, notes, highlights } = input;
        const id = parseFeedId(idOf(request));
        const repo = services();
        const saved =
          id === undefined
            ? undefined
            : await repo.models.reading.saveArticle(caller.uid, id, tags);
        const annotated =
          saved && (notes !== undefined || highlights !== undefined)
            ? await repo.models.reading.annotateSave(caller.uid, id!, {
                ...(notes === undefined ? {} : { notes }),
                ...(highlights === undefined ? {} : { highlights }),
              })
            : undefined;
        const result = saved && {
          ...saved,
          story: annotated ?? saved.story,
        };
        if (result) {
          runtime.runInBackground(
            services().deliverWebhooks.run(
              caller.uid,
              'save',
              saveResource(result.story),
            ),
          );
        }
        return result;
      },
    })
    .on('DELETE', {
      handle: async ({ request, caller }) => {
        const id = parseFeedId(idOf(request));
        const removed =
          id !== undefined &&
          (await services().reading.unsaveArticle(caller.uid, id));
        if (!removed) {
          throw ApiError.notFound('save');
        }
      },
    });
}

/** The save-item controller bound to the production resolver. */
export const saveItem = createSaveItem();

/** A tag on the person's saves as the API shows it. */
interface SaveTagResource {
  readonly name: string;
  readonly count: number;
}

/**
 * `GET /api/users/self/saves/tags`: every tag on the person's saves with how
 * many saves carry it, by name. 401 when not signed in.
 */
export function createSaveTagsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  }).on('GET', {
    headers: NO_STORE,
    handle: async ({ caller }): Promise<{ items: SaveTagResource[] }> => {
      const counts = await services().reading.savedTagCounts(caller.uid);
      return {
        items: counts.map((t) => ({
          name: t.tag,
          count: t.count,
        })),
      };
    },
  });
}

/** The save-tags controller bound to the production resolver. */
export const saveTagsCollection = createSaveTagsCollection();

/** The tag a `/saves/tags/:name` path names. */
function tagOf(request: Request): string {
  try {
    return decodeURIComponent(idOf(request));
  } catch {
    return '';
  }
}

/**
 * `PATCH /api/users/self/saves/tags/:name` {name}: rename the tag on every
 * save carrying it (merging into a tag of that name). 200 with the tag as it
 * is now, 400 for a body that is not a valid tag, 415 for a non-JSON body.
 *
 * `DELETE /api/users/self/saves/tags/:name`: take the tag off every save; the
 * saves stay. 204.
 *
 * Both answer 404 when no save carries the tag, and 401/403 when not signed
 * in or cross-site.
 */
export function createSaveTagItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  })
    .on('PATCH', {
      missing: 'tag',
      headers: NO_STORE,
      handle: async ({
        request,
        caller,
      }): Promise<SaveTagResource | undefined> => {
        const body = await jsonObjectOf(request, {
          notObject: 'The tag must be a JSON object.',
        });
        const input = parseSaveTagInput(body);
        if (!input.ok) {
          throw ApiError.badRequest('The tag is not valid.', input.errors);
        }
        const name = input.name;
        const repo = services();
        if (
          !(await repo.reading.retagSaves(caller.uid, tagOf(request), name))
        ) {
          return undefined;
        }
        const counts = await repo.reading.savedTagCounts(caller.uid);
        const tag = counts.find((t) => t.tag === name);
        return tag ? { name, count: tag.count } : undefined;
      },
    })
    .on('DELETE', {
      handle: async ({ request, caller }) => {
        const changed = await services().reading.retagSaves(
          caller.uid,
          tagOf(request),
        );
        if (!changed) {
          throw ApiError.notFound('tag');
        }
      },
    });
}

/** The save-tag controller bound to the production resolver. */
export const saveTagItem = createSaveTagItem();

/** How many saves came from one of the person's feeds. */
interface SaveFeedResource {
  readonly feed_id: string;
  readonly count: number;
}

/**
 * `GET /api/users/self/saves/feeds`: how many of the person's saves came from
 * each feed they follow. 401 when not signed in.
 */
export function createSaveFeedsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  }).on('GET', {
    headers: NO_STORE,
    handle: async ({ caller }): Promise<{ items: SaveFeedResource[] }> => {
      const repo = services();
      const [counts, feeds] = await Promise.all([
        repo.models.reading.savedSourceCounts(caller.uid),
        repo.models.feeds.listFeeds(caller.uid),
      ]);
      return {
        items: feeds.flatMap((feed) => {
          const count = counts.find((c) => c.source_id === feed.source_id);
          return count
            ? [{ feed_id: String(feed.id), count: count.count }]
            : [];
        }),
      };
    },
  });
}

/** The save-feeds controller bound to the production resolver. */
export const saveFeedsCollection = createSaveFeedsCollection();
