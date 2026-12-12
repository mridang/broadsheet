/**
 * @packageDocumentation
 *
 * Issues on the wire: the representation `/api/editions/self/issues/{date}`
 * sends for one day's paper, the short form the list of issues shows, and
 * checking the body that asks for an issue to be laid out again.
 */

import { IssueDates } from '@/domain/modules/editions';
import { DEFAULT_LIMIT, MAX_LIMIT, paging } from '@/lib/api/paging';
import { verdict } from '@/domain/render/tiers';
import type { Tier, Training, Verdict } from '@/domain/render/tiers';
import type { Issue } from '@/domain/workflows';
import type { IssueListing } from '@/domain/modules/editions';
import type { Category } from '@/domain/modules/sections';

const issueDates = new IssueDates();

/** One story as the issue prints it. */
export interface IssueStoryResource {
  readonly article_id: string;
  readonly tier: Tier;
  readonly also_covered_by: readonly string[];
  /** The other copies of the story, folded into this one. */
  readonly covered_by: readonly IssueSiblingResource[];
}

/** Another source's copy of a story. */
export interface IssueSiblingResource {
  readonly article_id: string;
  readonly source: string;
  readonly url: string;
  /** 'title' when the headlines match, 'related' when only the meaning does. */
  readonly match: 'title' | 'related';
  readonly title?: string;
  readonly published_at?: string;
  /** Whether the person has read this copy. */
  readonly read: boolean;
  /** The person's training on it: 1 likes, -1 dislikes, -2 strongly, 0 neither. */
  readonly score: Verdict;
  /** With the expanded preview: the copy's picture and opening. */
  readonly image?: string;
  readonly excerpt?: string;
}

/** What the person who reads an issue has done, which marks its copies. */
export interface IssueView {
  readonly read: ReadonlySet<number>;
  readonly training: readonly Training[];
  readonly expanded: boolean;
}

/** A story the editor's note covers, and why it was picked. */
export interface BriefedStoryResource {
  readonly article_id: string;
  readonly category: Category;
}

/** One feed's desk in the issue. */
export interface IssueDeskResource {
  readonly feed_id: string;
  readonly title: string;
  readonly url: string;
  readonly stories: readonly IssueStoryResource[];
}

/** A section of the issue; the unfiled desks come in one with no name. */
export interface IssueSectionResource {
  readonly name?: string;
  readonly desks: readonly IssueDeskResource[];
}

/** One day's paper. Absent members are unknown, never null. */
export interface IssueResource {
  readonly date: string;
  readonly briefing?: string;
  readonly briefing_stories: readonly BriefedStoryResource[];
  readonly sections: readonly IssueSectionResource[];
  readonly created_at?: string;
}

/** One issue in the list of a person's issues. */
export interface IssueSummaryResource {
  readonly date: string;
  readonly briefing?: string;
  readonly created_at?: string;
}

/** A stored SQLite time as RFC 3339, or undefined when it does not parse. */
function timestamp(stored: string | null): string | undefined {
  if (!stored) {
    return undefined;
  }
  const ms = Date.parse(`${stored.replace(' ', 'T')}Z`);
  return Number.isNaN(ms) ? undefined : new Date(ms).toISOString();
}

/** The API's view of an issue. */
export function issueResource(
  issue: Readonly<Issue>,
  viewed?: IssueView,
): IssueResource {
  const view: IssueView = viewed ?? {
    read: new Set(),
    training: [],
    expanded: false,
  };
  const created = timestamp(issue.created_at);
  return {
    date: issue.date,
    ...(issue.briefing ? { briefing: issue.briefing } : {}),
    briefing_stories: issue.briefing_stories.map((s) => ({
      article_id: String(s.id),
      category: s.category,
    })),
    sections: issue.layout.groups.map((group) => ({
      ...(group.name ? { name: group.name } : {}),
      desks: group.desks.map((desk) => ({
        feed_id: String(desk.feed_id),
        title: desk.title,
        url: desk.url,
        stories: desk.stories.map((story) => ({
          article_id: String(story.id),
          tier: story.tier,
          also_covered_by: story.also,
          covered_by: (story.siblings ?? []).map((s) => ({
            article_id: String(s.id),
            source: s.source,
            url: s.url,
            match: s.tier,
            ...(s.title ? { title: s.title } : {}),
            ...(s.published_at ? { published_at: s.published_at } : {}),
            read: view.read.has(s.id),
            score: verdict(
              { title: s.title ?? null, source: s.source },
              view.training,
            ),
            ...(view.expanded && s.image ? { image: s.image } : {}),
            ...(view.expanded && s.excerpt ? { excerpt: s.excerpt } : {}),
          })),
        })),
      })),
    })),
    ...(created ? { created_at: created } : {}),
  };
}

/** The API's view of one issue in a list. */
export function issueSummaryResource(
  issue: Readonly<IssueListing>,
): IssueSummaryResource {
  const created = timestamp(issue.created_at);
  return {
    date: issue.date,
    ...(issue.briefing ? { briefing: issue.briefing } : {}),
    ...(created ? { created_at: created } : {}),
  };
}

/** A checked request to lay out an issue, or what was wrong with it. */
export type IssueRequestInput =
  | { readonly ok: true; readonly date: string }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * Check the body of `POST /api/editions/self/issues`: `date`, a calendar date
 * written YYYY-MM-DD, and nothing else.
 */
export function parseIssueRequest(
  body: Readonly<Record<string, unknown>>,
): IssueRequestInput {
  const date = body['date'];
  const errors = [
    ...Object.keys(body)
      .filter((k) => k !== 'date')
      .map((k) => `${k}: not a member of an issue request.`),
    ...(typeof date !== 'string' || !issueDates.isIssueDate(date)
      ? ['date: must be a date written YYYY-MM-DD.']
      : []),
  ];
  return errors.length > 0 || typeof date !== 'string'
    ? { ok: false, errors }
    : { ok: true, date };
}

/** Where a page of the list of issues starts and how long it is. */
export interface IssueQuery {
  /** Only issues before this date: the last one already shown. */
  readonly before?: string;
  readonly limit: number;
}

/** A checked list query, or what was wrong with it. */
export type IssueQueryInput =
  | { readonly ok: true; readonly query: IssueQuery }
  | { readonly ok: false; readonly errors: readonly string[] };

/**
 * Check the query of `GET /api/editions/self/issues`: `cursor` one this API
 * issued and `limit` a whole number from 1 to the page maximum. Other
 * parameters are refused.
 */
export function parseIssueQuery(params: URLSearchParams): IssueQueryInput {
  const cursor = params.get('cursor');
  const before = cursor === null ? undefined : paging.decodeCursor(cursor)?.key;
  const rawLimit = params.get('limit');
  const limit = rawLimit === null ? DEFAULT_LIMIT : Number(rawLimit);
  const limitOk = Number.isInteger(limit) && limit >= 1 && limit <= MAX_LIMIT;
  const errors: string[] = [
    ...new Set(params.keys())
      .values()
      .filter((key) => key !== 'cursor' && key !== 'limit')
      .map((key) => `${key}: not a parameter of this list.`),
    ...(cursor !== null &&
    (before === undefined || !issueDates.isIssueDate(before))
      ? ['cursor: not a cursor of this list.']
      : []),
    ...(rawLimit !== null && !limitOk
      ? [`limit: must be a whole number from 1 to ${MAX_LIMIT}.`]
      : []),
  ];
  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, query: { before, limit } };
}
