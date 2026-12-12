/**
 * @packageDocumentation
 *
 * The custom-edition API as controllers over the `lib/api` framework:
 * adding, changing and removing the named papers a person keeps beside their
 * default one, and reading one day's issue of one. Each runs as the signed-in
 * person and answers 404 for an edition that is not theirs.
 */

import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import {
  editionResource,
  parseEditionInput,
} from '@/app/_api/edition-resource';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/app/_api/feeds';
import { issueResource } from '@/domain/api/issue-resource';
import { Api, ApiError } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';
import { IssueDates } from '@/domain/modules/editions';
import type { Data } from '@/domain/services';
import type { Parse } from '@/lib/endpoint';
import type { CustomEdition, EditionChanges } from '@/domain/modules/editions';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type { Issue } from '@/domain/workflows';

const issueDates = new IssueDates();

/** The changes an edition body names, checked as the body is read. */
const editionBody =
  (required: boolean): Parse<EditionChanges> =>
  (body) => {
    const input = parseEditionInput(body, required);
    return input.ok ? { ok: true, value: input.changes } : input;
  };

/** Refuse sections that are not the caller's, as a 400 naming them. */
async function checkSections(
  repo: Data,
  uid: number,
  changes: EditionChanges,
): Promise<void> {
  if (!changes.section_ids?.length) {
    return;
  }
  const sections = await repo.subscriptions.listSections(uid);
  const own = new Set(sections.map((s) => s.id));
  const foreign = changes.section_ids.filter((id) => !own.has(id));
  if (foreign.length > 0) {
    throw ApiError.badRequest(
      'The edition is not valid.',
      foreign.map((id) => `section_ids: no section ${id}.`),
    );
  }
}

/** The edition id in `/api/editions/{id}/...`, when it can name one. */
export function editionIdOf(request: Request): number | undefined {
  const segments = new URL(request.url).pathname.split('/');
  return parseFeedId(segments[3] ?? '');
}

/** The body fields every edition write reads, with their wording. */
const EDITION_BODY = {
  notObject: 'The edition must be a JSON object.',
  invalid: 'The edition is not valid.',
} as const;

/**
 * `POST /api/editions` {name, section_ids?, query?, tag?}: add a custom
 * edition. 201 with it and its `Location`, 400 for a body that is not a valid
 * edition (or names a section that is not the caller's), 401/403 when not
 * signed in or cross-site, 415 for a non-JSON body.
 */
export function createEditionsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
    origin: (request) => appOrigins.of(request),
  }).on('POST', {
    input: editionBody(true),
    body: EDITION_BODY,
    created: true,
    location: (edition) => `/api/editions/${edition.id}`,
    view: editionResource,
    handle: async ({ input: changes, caller: uid }) => {
      const repo = services();
      await checkSections(repo, uid, changes);
      return repo.editions.addCustomEdition(uid, {
        ...changes,
        name: changes.name!,
      });
    },
  });
}

/** The edition-collection controller bound to the production resolver. */
export const editionsCollection = createEditionsCollection();

/**
 * `PATCH /api/editions/:id` {name?, section_ids?, query?, tag?}: change the
 * edition's name or rules. 200 with it, 400 for a body that is not a valid
 * change, 415 for a non-JSON body.
 *
 * `DELETE /api/editions/:id`: remove the edition and its issues. 204.
 *
 * Both answer 404 when the caller has no such edition (or the id cannot name
 * one, as `self` cannot), and 401/403 when not signed in or cross-site.
 */
export function createEditionItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  })
    .on('PATCH', {
      input: editionBody(false),
      body: EDITION_BODY,
      missing: 'edition',
      headers: { 'Cache-Control': 'no-store' },
      view: editionResource,
      handle: async ({
        input: changes,
        caller: uid,
        request,
      }): Promise<CustomEdition | undefined> => {
        const id = parseFeedId(idOf(request));
        if (id === undefined) {
          return undefined;
        }
        const repo = services();
        if (!(await repo.editions.getCustomEdition(uid, id))) {
          return undefined;
        }
        await checkSections(repo, uid, changes);
        return repo.editions.updateCustomEdition(uid, id, changes);
      },
    })
    .on('DELETE', {
      handle: async ({ caller: uid, request }) => {
        const id = parseFeedId(idOf(request));
        if (
          id === undefined ||
          !(await services().editions.removeCustomEdition(uid, id))
        ) {
          throw ApiError.notFound('edition');
        }
      },
    });
}

/** The edition-item controller bound to the production resolver. */
export const editionItem = createEditionItem();

/**
 * `GET /api/editions/:id/issues/:date`: the stored issue of one of the
 * caller's custom editions for that day. 200, 404 when the caller has no such
 * edition, no issue was laid out that day, or the date is not a calendar
 * date; 401 when not signed in.
 */
export function createEditionIssueItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('GET', {
    missing: 'issue',
    headers: { 'Cache-Control': 'private, no-cache' },
    view: (issue: Issue) => issueResource(issue),
    handle: async ({ caller: uid, request }): Promise<Issue | undefined> => {
      const id = editionIdOf(request);
      const date = idOf(request);
      if (id === undefined || !issueDates.isIssueDate(date)) {
        return undefined;
      }
      const repo = services();
      return (await repo.editions.getCustomEdition(uid, id))
        ? repo.storedEditionIssue.run(id, date)
        : undefined;
    },
  });
}

/** The edition-issue controller bound to the production resolver. */
export const editionIssueItem = createEditionIssueItem();
