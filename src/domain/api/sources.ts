/**
 * @packageDocumentation
 *
 * Trending sources: `GET /api/sources?order=` ranks the feeds people across
 * the app read, spend time on, or newly follow, like NewsBlur's trending
 * feeds. It shows only counts, never who.
 */

import { Api, ApiError } from '@/lib/api';
import { MAX_LIMIT } from '@/lib/api/paging';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { parseSourceQuery, sourceResource } from '@/domain/api/source-resource';
import { rankedSourceResource } from '@/domain/api/discover';
import { getDatabase } from '@/domain/db/client';
import { Repository } from '@/domain/repository';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** A search of the sources anyone follows: its text and how many to list. */
interface SourceSearch {
  readonly q: string;
  readonly limit: number;
}

/**
 * The page size of a search: 10 when absent, otherwise a whole number from 1 to
 * the page maximum; `undefined` when it is not one.
 */
function searchLimit(raw: string | null): number | undefined {
  if (raw === null) {
    return 10;
  }
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= MAX_LIMIT ? n : undefined;
}

/**
 * Check a search of `GET /api/sources?q&limit` (NewsBlur's feed
 * autocomplete): `q` from 2 to 200 characters, `limit` a page size, and no
 * other parameter.
 */
export function parseSourceSearch(
  params: URLSearchParams,
): { ok: true; search: SourceSearch } | { ok: false; errors: string[] } {
  const q = (params.get('q') ?? '').trim();
  const limit = searchLimit(params.get('limit'));
  const errors = [
    ...new Set(params.keys())
      .values()
      .filter((key) => key !== 'q' && key !== 'limit')
      .map((key) => `${key}: not a parameter of a search.`),
    ...(q.length < 2 || q.length > 200 ? ['q: from 2 to 200 characters.'] : []),
    ...(limit === undefined ? ['limit: not a valid page size.'] : []),
  ];
  return errors.length > 0 || limit === undefined
    ? { ok: false, errors }
    : { ok: true, search: { q, limit } };
}

/**
 * `GET /api/sources?order=&window=&cursor=&limit=`: the trending sources,
 * most first. With `q` instead, `GET /api/sources?q=&limit=`: the sources
 * anyone follows whose title or address holds `q`, most followed first, each
 * saying whether the caller follows it, as one page. 200 with
 * `{self, next?, items}`, 400 for a bad parameter, 401 when not signed in.
 */
export function createSourcesCollection(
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
    headers: { 'Cache-Control': 'private, no-cache' },
    handle: async ({ request, caller }) => {
      const params = new URL(request.url).searchParams;
      const repo = new Repository(getDatabase());
      if (params.has('q')) {
        const search = parseSourceSearch(params);
        if (!search.ok) {
          throw ApiError.badRequest('The search is not valid.', search.errors);
        }
        const found = await repo.searchSources(
          caller.uid,
          search.search.q,
          search.search.limit,
        );
        return { items: found.map((source) => rankedSourceResource(source)) };
      }
      const input = parseSourceQuery(params);
      if (!input.ok) {
        throw ApiError.badRequest('The list is not valid.', input.errors);
      }
      const { query } = input;
      const rows = await repo.trendingSources(query);
      const items = rows.slice(0, query.limit);
      const last = rows.length > query.limit ? items.at(-1) : undefined;
      return {
        items: items.map((s) => sourceResource(s, query.order)),
        next: last
          ? { key: String(last.count), id: String(last.id) }
          : undefined,
      };
    },
  });
}

/** The sources controller bound to the production resolver. */
export const sourcesCollection = createSourcesCollection();
