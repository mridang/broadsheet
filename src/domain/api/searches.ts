/**
 * @packageDocumentation
 *
 * Saved searches as operations over the `lib/api` framework: the archive
 * searches a person keeps (NewsBlur's saved searches), each optionally within
 * one of their feeds, listed, kept and forgotten. Each runs as the signed-in
 * person.
 */

import { Api, ApiError } from '@/lib/api';
import { jsonObjectOf } from '@/lib/endpoint';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/domain/api/feeds';
import { newestPage } from '@/domain/api/paging';
import { parseSearchInput, searchResource } from '@/domain/api/search-resource';
import { Repository } from '@/domain/repository';
import { getDatabase } from '@/domain/db/client';
import type { SavedSearch } from '@/domain/repository';
import type { CurrentUserResolver } from '@/domain/api/auth';

const location = (s: SavedSearch) => `/api/users/self/searches/${s.id}`;

/** The result of keeping a search: the search and whether it was new. */
interface Kept {
  readonly search: SavedSearch;
  readonly created: boolean;
}

/**
 * `GET /api/users/self/searches`: the person's saved searches, newest first,
 * one page at a time. 400 for a bad cursor or limit.
 *
 * `POST /api/users/self/searches` {query, feed_id?}: keep a search. 201 with
 * it and its `Location`, 200 with the same search when it was kept before, 400
 * for a body that is not a valid search or names a feed that is not the
 * person's, 415 for a non-JSON body.
 *
 * Both answer 401/403 when not signed in or cross-site.
 */
export function createSearchesCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  })
    .on('GET', {
      list: true,
      headers: { 'Cache-Control': 'no-store' },
      view: (search: SavedSearch) => searchResource(search),
      handle: async ({ caller, page }) => {
        const searches = await new Repository(getDatabase()).listSearches(
          caller.uid,
        );
        return newestPage(
          searches,
          (s) => ({ key: s.created_at ?? '', id: String(s.id) }),
          { after: page.after, limit: page.limit },
        );
      },
    })
    .on('POST', {
      created: (out: Kept) => out.created,
      location: (out: Kept) => location(out.search),
      view: (out: Kept) => searchResource(out.search),
      handle: async ({ request, caller }): Promise<Kept> => {
        const body = await jsonObjectOf(request, {
          notObject: 'The saved search must be a JSON object.',
        });
        const input = parseSearchInput(body);
        if (!input.ok) {
          throw ApiError.badRequest(
            'The saved search is not valid.',
            input.errors,
          );
        }
        const { query, feed_id } = input.input;
        const repo = new Repository(getDatabase());
        if (feed_id !== null && !(await repo.getFeed(caller.uid, feed_id))) {
          throw ApiError.badRequest('The saved search is not valid.', [
            'feed_id: no such feed.',
          ]);
        }
        return repo.addSearch(caller.uid, query, feed_id);
      },
    });
}

/** The saved-search collection controller bound to the production resolver. */
export const searchesCollection = createSearchesCollection();

/**
 * `DELETE /api/users/self/searches/:id`: forget a saved search. 204, 404 when
 * the person has no such search (or the id cannot name one), 401/403 when not
 * signed in or cross-site.
 */
export function createSearchItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  }).on('DELETE', {
    handle: async ({ request, caller }) => {
      const id = parseFeedId(idOf(request));
      const removed =
        id !== undefined &&
        (await new Repository(getDatabase()).removeSearch(caller.uid, id));
      if (!removed) {
        throw ApiError.notFound('saved search');
      }
    },
  });
}

/** The saved-search item controller bound to the production resolver. */
export const searchItem = createSearchItem();
