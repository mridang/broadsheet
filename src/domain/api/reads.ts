/**
 * @packageDocumentation
 *
 * Read tracking: noting that the signed-in person opened a story, so the
 * paper dims it today and leaves it out of later editions; marking it unread
 * again; and marking a whole feed, section, edition or paper read at once.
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
import { Repository } from '@/domain/repository';
import { getDatabase } from '@/domain/db/client';
import { MAX_READ_SECONDS } from '@/domain/trending';
import type { CurrentUserResolver } from '@/domain/api/auth';

const TIME_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/iu;
const PARSE_READ_SCOPE_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;

/**
 * Note the other copies of these clustered stories as read, when the person
 * asked for that (`cluster_mark_read`).
 */
export async function readCopies(
  repo: Repository,
  uid: number,
  ids: readonly number[],
): Promise<void> {
  const prefs = await repo.getPreferences(uid);
  if (!prefs.cluster_mark_read) {
    return;
  }
  // eslint-disable-next-line functional/no-loop-statements -- each story's copies are read in order, one await after another
  for (const id of ids) {
    // eslint-disable-next-line functional/no-loop-statements -- each copy is marked read in order, one await after another
    for (const sibling of await repo.clusterSiblingIds(uid, id)) {
      await repo.markRead(uid, sibling);
    }
  }
}

/** A read as the API shows it. */
interface ReadResource {
  readonly article_id: string;
  readonly seconds?: number;
}

/** A checked read-time body, or what was wrong with it. */
export type ReadTimeInput =
  | { readonly ok: true; readonly seconds: number }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * Check a read-time body: `seconds` a whole number from 0, the time the
 * person spent on the story (more than {@link MAX_READ_SECONDS} counts as
 * that). Other members are refused.
 */
export function parseReadTime(
  body: Readonly<Record<string, unknown>>,
): ReadTimeInput {
  const { seconds } = body;
  const whole =
    typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 0
      ? seconds
      : undefined;
  const errors = [
    ...Object.keys(body)
      .filter((key) => key !== 'seconds')
      .map((key) => `${key}: not a member of a read.`),
    ...(whole === undefined ? ['seconds: must be a whole number from 0.'] : []),
  ];
  return errors.length > 0 || whole === undefined
    ? { ok: false, errors }
    : { ok: true, seconds: Math.min(whole, MAX_READ_SECONDS) };
}

/** What noting a story as read gave: its id, and whether it was new to the person. */
interface ReadOutcome {
  readonly id: number;
  readonly first: boolean | undefined;
}

/**
 * `POST /api/users/self/reads/:article_id`: note the story as read. 201 with
 * its `Location` the first time, 200 after that, 404 when there is no such
 * article.
 *
 * `PATCH /api/users/self/reads/:article_id` {seconds}: note how long the
 * person spent on it; the longest time recorded stays. 200 with the read,
 * 400 for a bad body, 404 when they have no read of it, 415 for a non-JSON
 * body.
 *
 * `DELETE /api/users/self/reads/:article_id`: mark it unread again. 204, or
 * 404 when it was not read.
 *
 * All answer 401/403 when not signed in or cross-site. With the person's
 * `cluster_mark_read` preference on, a story's other copies (from sources
 * they follow) are noted as read with it.
 */
export function createReadItem(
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
      created: (out: ReadOutcome) => out.first === true,
      location: (out: ReadOutcome) => `/api/users/self/reads/${out.id}`,
      view: (out: ReadOutcome): ReadResource => ({
        article_id: String(out.id),
      }),
      handle: async ({ request, caller }): Promise<ReadOutcome | undefined> => {
        const id = parseFeedId(idOf(request));
        if (id === undefined) {
          return undefined;
        }
        const repo = new Repository(getDatabase());
        const first = await repo.markRead(caller.uid, id);
        if (first === undefined) {
          return undefined;
        }
        await readCopies(repo, caller.uid, [id]);
        return { id, first };
      },
    })
    .on('PATCH', {
      missing: 'read',
      headers: { 'Cache-Control': 'no-store' },
      handle: async ({
        request,
        caller,
      }): Promise<ReadResource | undefined> => {
        const body = await jsonObjectOf(request, {
          notObject: 'The read must be a JSON object.',
        });
        const input = parseReadTime(body);
        if (!input.ok) {
          throw ApiError.badRequest('The read is not valid.', input.errors);
        }
        const id = parseFeedId(idOf(request));
        if (id === undefined) {
          return undefined;
        }
        const stored = await new Repository(getDatabase()).recordReadTime(
          caller.uid,
          id,
          input.seconds,
        );
        return stored === undefined
          ? undefined
          : { article_id: String(id), seconds: stored };
      },
    })
    .on('DELETE', {
      handle: async ({ request, caller }) => {
        const id = parseFeedId(idOf(request));
        const removed =
          id !== undefined &&
          (await new Repository(getDatabase()).markUnread(caller.uid, id));
        if (!removed) {
          throw ApiError.notFound('read');
        }
      },
    });
}

/** The read-item controller bound to the production resolver. */
export const readItem = createReadItem();

/** The most ids one bulk mark-read may name: a whole edition fits. */
export const MAX_BULK_READS = 500;

/** Which stories a bulk mark-read covers, as the API takes it. */
interface ReadScopeInput {
  readonly article_ids?: readonly number[];
  readonly feed_ids?: readonly number[];
  readonly section_id?: number;
  readonly edition?: string;
  readonly before?: Date;
  readonly after?: Date;
}

/** A checked bulk mark-read body, or what was wrong with it. */
type ReadScopeBody =
  | { readonly ok: true; readonly scope: ReadScopeInput }
  | { readonly ok: false; readonly errors: readonly string[] };

/** A list of up to {@link MAX_BULK_READS} id strings as numbers, or undefined. */
function parseIds(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_BULK_READS) {
    return undefined;
  }
  const parsed = raw.map((v) =>
    typeof v === 'string' ? parseFeedId(v) : undefined,
  );
  return parsed.every((v) => v !== undefined) ? parsed : undefined;
}

/** An RFC 3339 time, or undefined. */
function time(raw: unknown): Date | undefined {
  if (typeof raw !== 'string' || !TIME_PATTERN.test(raw)) {
    return undefined;
  }
  const at = new Date(raw);
  return Number.isNaN(at.getTime()) ? undefined : at;
}

/**
 * Check a bulk mark-read body, which names at least one member, each
 * narrowing the rest:
 * `article_ids` and `feed_ids` lists of ids, `section_id` an id, `edition` a
 * `YYYY-MM-DD` date, `before` and `after` RFC 3339 times. Other members are
 * refused.
 */
export function parseReadScope(
  body: Readonly<Record<string, unknown>>,
): ReadScopeBody {
  const known = [
    'article_ids',
    'feed_ids',
    'section_id',
    'edition',
    'before',
    'after',
  ];
  const lists = (['article_ids', 'feed_ids'] as const).map((key) => ({
    key,
    sent: body[key] !== undefined,
    list: parseIds(body[key]),
  }));
  const rawSection = body['section_id'];
  const sectionId =
    typeof rawSection === 'string' ? parseFeedId(rawSection) : undefined;
  const edition = body['edition'];
  const editionOk =
    typeof edition === 'string' &&
    PARSE_READ_SCOPE_PATTERN.test(edition) &&
    !Number.isNaN(Date.parse(edition));
  const times = (['before', 'after'] as const).map((key) => ({
    key,
    sent: body[key] !== undefined,
    at: time(body[key]),
  }));
  const scope: ReadScopeInput = {
    ...Object.fromEntries(
      lists.flatMap(({ key, sent, list }) =>
        sent && list ? [[key, list]] : [],
      ),
    ),
    ...(body['section_id'] !== undefined && sectionId !== undefined
      ? { section_id: sectionId }
      : {}),
    ...(edition !== undefined && editionOk ? { edition } : {}),
    ...Object.fromEntries(
      times.flatMap(({ key, sent, at }) => (sent && at ? [[key, at]] : [])),
    ),
  };
  const found = [
    ...Object.keys(body)
      .filter((key) => !known.includes(key))
      .map((key) => `${key}: not a member of a read scope.`),
    ...lists.flatMap(({ key, sent, list }) =>
      sent && !list
        ? [`${key}: must be a list of 1 to ${MAX_BULK_READS} ids.`]
        : [],
    ),
    ...(body['section_id'] !== undefined && sectionId === undefined
      ? ['section_id: not a section id.']
      : []),
    ...(edition !== undefined && !editionOk
      ? ['edition: must be a YYYY-MM-DD date.']
      : []),
    ...times.flatMap(({ key, sent, at }) =>
      sent && !at ? [`${key}: must be an RFC 3339 time.`] : [],
    ),
  ];
  const errors =
    found.length === 0 && Object.keys(scope).length === 0
      ? [
          `A read scope names at least one of ${known.join(', ')}; send before as now to mark everything read.`,
        ]
      : found;
  return errors.length > 0 ? { ok: false, errors } : { ok: true, scope };
}

/**
 * `POST /api/users/self/reads` {article_ids?, feed_ids?, section_id?,
 * edition?, before?, after?}: mark the person's unread stories read, as
 * NewsBlur's mark-all, mark-feed and mark-stories read: those the members
 * name, each narrowing the rest (`before` as now marks everything). 200 with
 * the stories now read (ids not in the person's feeds are left out), 400 for
 * a body that is not a valid scope or names a feed or section the person does
 * not have, 415 for a non-JSON body, 401/403 when not signed in or
 * cross-site. Their other copies are read too, as for one.
 */
export function createReadsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<{ readonly uid: number }>({
    auth: {
      authenticate: async (request) => ({
        uid: await liveUid(request, resolver),
      }),
    },
  }).on('POST', {
    handle: async ({ request, caller }) => {
      const body = await jsonObjectOf(request, {
        notObject: 'The read scope must be a JSON object.',
      });
      const input = parseReadScope(body);
      if (!input.ok) {
        throw ApiError.badRequest('The read scope is not valid.', input.errors);
      }
      const scope = input.scope;
      const repo = new Repository(getDatabase());
      const feeds = await repo.listFeeds(caller.uid);
      const named = scope.feed_ids?.map((id) => feeds.find((f) => f.id === id));
      const errors = [
        ...(named?.some((f) => !f) ? ['feed_ids: no such feed.'] : []),
        ...(scope.section_id !== undefined &&
        !(await repo.getSection(caller.uid, scope.section_id))
          ? ['section_id: no such section.']
          : []),
      ];
      if (errors.length > 0) {
        throw ApiError.badRequest('The read scope is not valid.', errors);
      }
      const sectionId = scope.section_id;
      const filed =
        sectionId === undefined
          ? undefined
          : feeds.filter((f) => f.section_id === sectionId);
      const chosen = [named, filed].filter((list) => list !== undefined);
      const [firstSources, ...otherSources] = chosen.map(
        (list) => new Set(list.map((f) => f!.source_id)),
      );
      const sourceIds = firstSources
        ? otherSources.reduce((a, b) => a.intersection(b), firstSources)
        : undefined;
      const done = await repo.markAllRead(caller.uid, {
        ...(sourceIds ? { sourceIds: [...sourceIds] } : {}),
        ...(scope.article_ids ? { articleIds: scope.article_ids } : {}),
        ...(scope.edition ? { edition: scope.edition } : {}),
        ...(scope.before ? { before: scope.before } : {}),
        ...(scope.after ? { after: scope.after } : {}),
      });
      await readCopies(repo, caller.uid, done);
      return {
        items: done.map((id): ReadResource => ({ article_id: String(id) })),
      };
    },
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** The read-collection controller bound to the production resolver. */
export const readsCollection = createReadsCollection();
