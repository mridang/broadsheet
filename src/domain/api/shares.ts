/**
 * @packageDocumentation
 *
 * Shared stories: anyone signed in lists the shares, everyone's or chosen
 * people's, and a person shares a story from their feeds with a comment, or
 * stops sharing it. A share is keyed by the article it shares.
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
import {
  parseShareInput,
  parseSharerIds,
  shareResource,
} from '@/domain/api/share-resource';
import { Repository } from '@/domain/repository';
import { ShareRepository } from '@/domain/shares';
import { getDatabase } from '@/domain/db/client';
import type { SharedStory } from '@/domain/shares';
import type { CurrentUserResolver } from '@/domain/api/auth';

/**
 * The body of a share, which may be left out: no body and no `Content-Type`
 * is a share with no comment.
 */
async function optionalObject(
  request: Request,
): Promise<Readonly<Record<string, unknown>>> {
  if (!request.headers.has('content-type') && !(await request.clone().text())) {
    return {};
  }
  return jsonObjectOf(request, {
    notObject: 'The share must be a JSON object.',
  });
}

/** A share's place in the newest-first list: its id, as shares never move. */
const positionOf = (s: SharedStory) => ({
  key: s.shared_at ?? '',
  id: String(s.id),
});

/** The result of sharing a story: the share, and whether it was new. */
interface Shared {
  readonly story: SharedStory;
  readonly created: boolean;
}

/**
 * `GET /api/shares?user_id&limit&cursor`: the stories people shared, newest
 * first, only those of the people `user_id` names when given. 400 for a bad
 * parameter, 401 when not signed in.
 */
export function createSharesCollection(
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
    headers: { 'Cache-Control': 'no-store' },
    view: (share: SharedStory) => shareResource(share),
    handle: async ({ request, page }) => {
      const sharers = parseSharerIds(
        new URL(request.url).searchParams.getAll('user_id'),
      );
      if (!sharers.ok) {
        throw ApiError.badRequest('The query is not valid.', sharers.errors);
      }
      const { limit, after } = page;
      const rows = await new ShareRepository(getDatabase()).list({
        limit,
        ...(sharers.ids ? { userIds: sharers.ids } : {}),
        ...(after ? { before: Number(after.id) } : {}),
      });
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return rows.length > limit && last
        ? { items, next: positionOf(last) }
        : { items };
    },
  });
}

/** The share-collection controller bound to the production resolver. */
export const sharesCollection = createSharesCollection();

/**
 * `POST /api/users/self/shares/:article_id` {comments?}: share a story from
 * the person's feeds. 201 with the share and its `Location`; 200 when it was
 * shared already (its comment now the one sent); 400 for a body that is not a
 * valid share, 415 for one that is not JSON.
 *
 * `DELETE /api/users/self/shares/:article_id`: stop sharing it. 204.
 *
 * Both answer 404 when there is no such article or share, and 401/403 when
 * not signed in or cross-site.
 */
export function createShareItem(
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
      created: (out: Shared) => out.created,
      location: (out: Shared) =>
        `/api/users/self/shares/${shareResource(out.story).article_id}`,
      view: (out: Shared) => shareResource(out.story),
      handle: async ({ request, caller }): Promise<Shared | undefined> => {
        const input = parseShareInput(await optionalObject(request));
        if (!input.ok) {
          throw ApiError.badRequest('The share is not valid.', input.errors);
        }
        const id = parseFeedId(idOf(request));
        const db = getDatabase();
        if (
          id === undefined ||
          !(await new Repository(db).getArticle(caller.uid, id))
        ) {
          return undefined;
        }
        return new ShareRepository(db).share(caller.uid, id, input.comments);
      },
    })
    .on('DELETE', {
      handle: async ({ request, caller }) => {
        const id = parseFeedId(idOf(request));
        const removed =
          id !== undefined &&
          (await new ShareRepository(getDatabase()).unshare(caller.uid, id));
        if (!removed) {
          throw ApiError.notFound('share');
        }
      },
    });
}

/** The share-item controller bound to the production resolver. */
export const shareItem = createShareItem();
