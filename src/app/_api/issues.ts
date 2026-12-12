/**
 * @packageDocumentation
 *
 * The issue API as REST resources over `@/lib/api`: listing the papers the
 * signed-in person was given, reading one day's, and asking for a day to be
 * laid out again (with a fresh editor's note), all from their default edition
 * (`self`; custom editions take their own id in the same place).
 */

import {
  issueResource,
  issueSummaryResource,
  parseIssueQuery,
  parseIssueRequest,
} from '@/domain/api/issue-resource';
import { Api, ApiError } from '@/lib/api';
import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import { idOf } from '@/app/_api/feeds';
import { dataServices, services } from '@/domain/services';
import { getDatabase } from '@/domain/db/client';
import { IssueDates } from '@/domain/modules/editions';
import { runtime } from '@/lib/cloudflare';
import type { Data } from '@/domain/services';
import type { Slice } from '@/lib/api';
import type { Issue } from '@/domain/workflows';
import type { IssueListing } from '@/domain/modules/editions';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type { IssueView } from '@/domain/api/issue-resource';
import type { Parsed } from '@/lib/endpoint';

const issueDates = new IssueDates();

/** Lays out and stores one person's issue for a day, with its note. */
export type Publisher = (userId: number, date: string) => Promise<void>;

/** The production publisher: Workers AI and D1 from the Worker's bindings. */
const publishWithEnv: Publisher = async (userId, date) => {
  await dataServices(getDatabase(), runtime.env()).publishIssue.run(
    userId,
    date,
  );
};

/** What `uid` has done that marks an issue's copies. */
async function viewFor(repo: Data, uid: number): Promise<IssueView> {
  const [reads, training, prefs] = await Promise.all([
    repo.models.reading.readState(uid),
    repo.filters.listClassifiers(uid),
    repo.preferences.get(uid),
  ]);
  return {
    read: reads.ids,
    training,
    expanded: prefs.cluster_preview_style === 'expanded',
  };
}

/** One day's issue as the API shows it, with what the person has read. */
interface Found {
  readonly issue: Issue;
  readonly view: IssueView;
}

/** Check the body of a request to lay out an issue, as the API checks a body. */
function checkIssueRequest(
  body: Readonly<Record<string, unknown>>,
): Parsed<string> {
  const check = parseIssueRequest(body);
  return check.ok ? { ok: true, value: check.date } : check;
}

/**
 * `GET /api/editions/self/issues/:date`: the stored issue of the person's
 * default edition for that day. 200, 404 when no issue was laid out that day
 * (or the date is not a calendar date), 401 when not signed in.
 */
export function createIssueItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('GET', {
    handle: async ({ request, caller }): Promise<Found | undefined> => {
      const date = idOf(request);
      if (!issueDates.isIssueDate(date)) {
        return undefined;
      }
      const repo = services();
      const issue = await repo.storedIssue.run(caller, date);
      return issue ? { issue, view: await viewFor(repo, caller) } : undefined;
    },
    missing: 'issue',
    view: ({ issue, view }) => issueResource(issue, view),
    headers: { 'Cache-Control': 'private, no-cache' },
  });
}

/** The issue-item controller bound to the production resolver. */
export const issueItem = createIssueItem();

/** What laying an issue out came to: the issue, whether one existed before, and its view. */
interface Published extends Found {
  readonly replaced: boolean;
}

/**
 * `GET /api/editions/self/issues?cursor=&limit=`: the person's stored issues,
 * newest first. 200 with `{self, next?, items}`, 400 for a bad parameter.
 *
 * `POST /api/editions/self/issues` `{date}`: lay that day out again and write
 * a fresh editor's note. 201 with the issue and its `Location`, or 200 when
 * it replaced one; 400 for a bad body, 404 when the person has no edition
 * that day.
 *
 * Both answer 401 when not signed in; a cross-site POST is 403.
 */
export function createIssuesCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
  publish: Publisher = publishWithEnv,
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  })
    .on('GET', {
      list: true,
      handle: async ({ request, caller }): Promise<Slice<IssueListing>> => {
        const query = parseIssueQuery(new URL(request.url).searchParams);
        if (!query.ok) {
          throw ApiError.badRequest('The list is not valid.', query.errors);
        }
        const rows = await services().editions.listIssues(
          caller,
          query.query.limit + 1,
          query.query.before,
        );
        const items = rows.slice(0, query.query.limit);
        const last = rows.length > query.query.limit ? items.at(-1) : undefined;
        return last
          ? { items, next: { key: last.date, id: last.date } }
          : { items };
      },
      view: issueSummaryResource,
      headers: { 'Cache-Control': 'private, no-cache' },
    })
    .on('POST', {
      input: checkIssueRequest,
      body: {
        notObject: 'The request must be a JSON object.',
        invalid: 'The request is not valid.',
      },
      handle: async ({
        input: date,
        caller,
      }): Promise<Published | undefined> => {
        const repo = services();
        const editions = await repo.models.feeds.listEditions(caller);
        if (!editions.includes(date)) {
          return undefined;
        }
        const replaced =
          (await repo.editions.getIssue(caller, date)) !== undefined;
        await publish(caller, date);
        const issue = await repo.storedIssue.run(caller, date);
        return issue
          ? { issue, replaced, view: await viewFor(repo, caller) }
          : undefined;
      },
      missing: 'edition',
      created: ({ replaced }) => !replaced,
      location: ({ issue }) => `/api/editions/self/issues/${issue.date}`,
      view: ({ issue, view }) => issueResource(issue, view),
    });
}

/** The issue-collection controller bound to production. */
export const issuesCollection = createIssuesCollection();
