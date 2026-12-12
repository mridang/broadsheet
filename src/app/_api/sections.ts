/**
 * @packageDocumentation
 *
 * The section API as operations over the `lib/api` framework: adding,
 * changing and removing the headings a person groups their feeds under. Each
 * runs as the signed-in person, as the feed controllers do.
 */

import { Api, ApiError } from '@/lib/api';
import { jsonObjectOf } from '@/lib/endpoint';
import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/app/_api/feeds';
import {
  parseSectionInput,
  sectionResource,
} from '@/domain/api/section-resource';
import { services } from '@/domain/services';
import type { Section, SectionChanges } from '@/domain/modules/subscriptions';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** Read and check a section body; a bad one is refused as its 400. */
async function decodeSection(
  request: Request,
  required: boolean,
): Promise<SectionChanges> {
  const body = await jsonObjectOf(request, {
    notObject: 'The section must be a JSON object.',
  });
  const input = parseSectionInput(body, required);
  if (!input.ok) {
    throw ApiError.badRequest('The section is not valid.', input.errors);
  }
  return input.changes;
}

/**
 * Whether a `DELETE` asks to unfollow the section's feeds too
 * (`?feeds=unfollow`), as deleting a NewsBlur folder does. Any other value of
 * `feeds` is refused.
 */
function unfollowsFeeds(request: Request): boolean {
  const feeds = new URL(request.url).searchParams.get('feeds');
  if (feeds === null || feeds === 'keep') {
    return false;
  }
  if (feeds === 'unfollow') {
    return true;
  }
  throw ApiError.badRequest('The removal is not valid.', [
    'feeds: must be keep or unfollow.',
  ]);
}

/** The refusal of a parent that is not the person's, or would make a loop. */
function noSuchParent(): ApiError {
  return ApiError.badRequest('The section is not valid.', [
    'parent_id: not one of your sections, or the section itself or one inside it.',
  ]);
}

/**
 * `POST /api/sections` {name, position?, parent_id?}: add a section, nested
 * under `parent_id` when given. 201 with it and its
 * `Location`, 400 for a body that is not a valid section, 401/403 when not
 * signed in or cross-site, 415 for a non-JSON body.
 */
export function createSectionsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  }).on('POST', {
    created: true,
    location: (out: Section) => `/api/sections/${out.id}`,
    view: (out: Section) => sectionResource(out),
    handle: async ({ request, caller }): Promise<Section> => {
      const {
        name,
        position,
        parent_id: parent,
        ...settings
      } = await decodeSection(request, true);
      const repo = services();
      if (
        parent !== null &&
        parent !== undefined &&
        !(await repo.subscriptions.canNestUnder(caller.uid, undefined, parent))
      ) {
        throw noSuchParent();
      }
      const section = await repo.subscriptions.addSection(
        caller.uid,
        name!,
        position,
        parent ?? null,
      );
      return Object.keys(settings).length > 0
        ? ((await repo.subscriptions.updateSection(
            caller.uid,
            section.id,
            settings,
          )) ?? section)
        : section;
    },
  });
}

/** The section-collection controller bound to the production resolver. */
export const sectionsCollection = createSectionsCollection();

/**
 * `PATCH /api/sections/:id` {name?, position?, parent_id?}: rename, reorder
 * or move the section under another (null for the top level); a parent that
 * is the section itself or inside it is a 400.
 * 200 with it, 400 for a body that is not a valid change, 415 for a non-JSON
 * body.
 *
 * `DELETE /api/sections/:id`: remove the section; its feeds stay, under their
 * other sections or none, and the sections in it move up to its parent. With
 * `?feeds=unfollow` the sections in it go too, with every feed filed only
 * inside them. 204, 400 for another `feeds` value.
 *
 * Both answer 404 when there is no such section (or the id cannot name one),
 * and 401/403 when not signed in or cross-site.
 */
export function createSectionItem(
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
      missing: 'section',
      headers: { 'Cache-Control': 'no-store' },
      view: (out: Section) => sectionResource(out),
      handle: async ({ request, caller }): Promise<Section | undefined> => {
        const changes = await decodeSection(request, false);
        const id = parseFeedId(idOf(request));
        const repo = services();
        if (
          id === undefined ||
          !(await repo.subscriptions.getSection(caller.uid, id))
        ) {
          return undefined;
        }
        if (
          typeof changes.parent_id === 'number' &&
          !(await repo.subscriptions.canNestUnder(
            caller.uid,
            id,
            changes.parent_id,
          ))
        ) {
          throw noSuchParent();
        }
        return repo.subscriptions.updateSection(caller.uid, id, changes);
      },
    })
    .on('DELETE', {
      handle: async ({ request, caller }) => {
        const id = parseFeedId(idOf(request));
        const removed =
          id !== undefined &&
          (await services().models.feeds.removeSection(
            caller.uid,
            id,
            unfollowsFeeds(request),
          ));
        if (!removed) {
          throw ApiError.notFound('section');
        }
      },
    });
}

/** The section-item controller bound to the production resolver. */
export const sectionItem = createSectionItem();
