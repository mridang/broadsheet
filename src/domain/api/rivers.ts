/**
 * @packageDocumentation
 *
 * Dashboard rivers: the story lists a person pins to the columns of their
 * front page, listed, pinned one at a time or all at once, and removed, as
 * NewsBlur's dashboard rivers are. Each runs as the signed-in person; a river
 * may only list the person's own feeds, sections, saved searches and
 * editions.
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
  parseRiverInput,
  parseRiverList,
  riverResource,
} from '@/domain/api/river-resource';
import { getDatabase } from '@/domain/db/client';
import { ownsTarget, parseRiverId, RiverRepository } from '@/domain/rivers';
import type { Database } from '@/domain/db/client';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type { River, RiverInput } from '@/domain/rivers';

/** The river a `POST` pinned, and whether its place was free before. */
interface Pinned {
  readonly river: River;
  readonly created: boolean;
}

/** Read a JSON object body; a bad one is refused as its 4xx. */
async function bodyOf(request: Request) {
  return jsonObjectOf(request, {
    notObject: 'The river must be a JSON object.',
  });
}

/** Refuse rivers that list something not the caller's, naming each. */
async function checkOwned(
  db: Database,
  uid: number,
  list: readonly RiverInput[],
): Promise<void> {
  const owned = await Promise.all(
    list.map(async (river) =>
      ownsTarget(db, uid, parseRiverId(river.river_id)!),
    ),
  );
  const errors = list.flatMap((river, index) =>
    owned[index] ? [] : [`river_id: no such ${river.river_id}.`],
  );
  if (errors.length > 0) {
    throw ApiError.badRequest('The river is not valid.', errors);
  }
}

/**
 * `GET /api/users/self/rivers`: the person's rivers, the left column then the
 * right, each in order. 401 when not signed in.
 *
 * `POST /api/users/self/rivers` {river_id, side, position}: pin a river there,
 * or change what the river already there lists. 201 with it and its
 * `Location`, or 200 when the place was taken.
 *
 * `PUT /api/users/self/rivers` {items}: replace every river at once. 200 with
 * them.
 *
 * Writes answer 400 for a bad body or a river that lists something not the
 * caller's, 401/403 when not signed in or cross-site, 415 for a non-JSON
 * body.
 */
export function createRiversCollection(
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
      handle: async ({ caller }) => {
        const rivers = await new RiverRepository(getDatabase()).list(
          caller.uid,
        );
        return { items: rivers.map((river) => riverResource(river)) };
      },
    })
    .on('POST', {
      created: (out: Pinned) => out.created,
      location: (out: Pinned) => `/api/users/self/rivers/${out.river.id}`,
      view: (out: Pinned) => riverResource(out.river),
      handle: async ({ request, caller }): Promise<Pinned> => {
        const input = parseRiverInput(await bodyOf(request));
        if (!input.ok) {
          throw ApiError.badRequest('The river is not valid.', input.errors);
        }
        const db = getDatabase();
        await checkOwned(db, caller.uid, [input.value]);
        return new RiverRepository(db).place(caller.uid, input.value);
      },
    })
    .on('PUT', {
      list: true,
      headers: { 'Cache-Control': 'no-store' },
      handle: async ({ request, caller }) => {
        const input = parseRiverList(await bodyOf(request));
        if (!input.ok) {
          throw ApiError.badRequest('The rivers are not valid.', input.errors);
        }
        const db = getDatabase();
        await checkOwned(db, caller.uid, input.value);
        const rivers = await new RiverRepository(db).replace(
          caller.uid,
          input.value,
        );
        return { items: rivers.map((river) => riverResource(river)) };
      },
    });
}

/** The river collection controller bound to the production resolver. */
export const riversCollection = createRiversCollection();

/**
 * `DELETE /api/users/self/rivers/:id`: unpin the river; the ones below it in
 * its column move up. 204, 404 when the caller has no such river, 401/403
 * when not signed in or cross-site.
 */
export function createRiverItem(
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
        (await new RiverRepository(getDatabase()).remove(caller.uid, id));
      if (!removed) {
        throw ApiError.notFound('river');
      }
    },
  });
}

/** The river item controller bound to the production resolver. */
export const riverItem = createRiverItem();
