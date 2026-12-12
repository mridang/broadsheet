/**
 * @packageDocumentation
 *
 * The article API as controllers over the `lib/api` framework: searching the
 * archive of every edition, and reading one article with its text. Each runs
 * as the signed-in person and shows only articles from sources they follow.
 */

import {
  articleDetailResource,
  articleResource,
  parseArticleQuery,
  trendingArticleResource,
} from '@/domain/api/article-resource';
import { lazyCookieResolver, liveUid } from '@/domain/api/auth';
import { parseFeedId } from '@/domain/api/feed-resource';
import { idOf } from '@/app/_api/feeds';
import { Api, ApiError } from '@/lib/api';
import { appOrigins } from '@/lib/cloudflare';
import { dataServices, services } from '@/domain/services';
import { getDatabase } from '@/domain/db/client';
import { withText } from '@/domain/scraping/index';
import type { Data } from '@/domain/services';
import type {
  Article,
  ArticleQuery,
  ArticleSummary,
} from '@/domain/modules/articles';
import type { DiscoveredArticle } from '@/domain/workflows';
import type { TrendingQuery } from '@/domain/modules/trending';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type {
  ArticleResource,
  ArticleQueryInput,
} from '@/domain/api/article-resource';

/** Who is calling: the signed-in person's id, as the cookie's live session says. */
const signedIn = (resolver: CurrentUserResolver) => ({
  authenticate: async (request: Request) => liveUid(request, resolver),
});

/** One page of articles, and where the next starts when more follow. */
interface ArticlePage {
  readonly items: readonly unknown[];
  readonly next?: { readonly key: string; readonly id: string };
}

/** A checked query: what the list is ordered and filtered by. */
type CheckedQuery = Extract<ArticleQueryInput, { ok: true }>;

/** Check the query of a search, or refuse it with the 400 that lists what is wrong. */
function decodeQuery(request: Request): CheckedQuery {
  const input = parseArticleQuery(new URL(request.url).searchParams);
  if (!input.ok) {
    throw ApiError.badRequest('The search is not valid.', input.errors);
  }
  return input;
}

/** The newest-first page of a search. */
async function searchPage(
  repo: Data,
  uid: number,
  query: ArticleQuery,
): Promise<ArticlePage> {
  const rows = await repo.models.feeds.searchArticles(uid, query);
  const items: ArticleSummary[] = rows.slice(0, query.limit);
  const last = items.at(-1);
  return {
    items: items.map((item) => articleResource(item)),
    ...(rows.length > query.limit && last
      ? { next: { key: String(last.id), id: String(last.id) } }
      : {}),
  };
}

/** A page of the articles most read or saved in the window. */
async function trendingPage(
  repo: Data,
  uid: number,
  trending: TrendingQuery,
): Promise<ArticlePage> {
  const rows = await repo.models.reading.trendingArticles(uid, trending);
  const items = rows.slice(0, trending.limit);
  const last = items.at(-1);
  return {
    items: items.map((row) => trendingArticleResource(row, trending.order)),
    ...(rows.length > trending.limit && last
      ? { next: { key: String(last.position), id: String(last.article.id) } }
      : {}),
  };
}

/**
 * `GET /api/articles?q=&order=&window=&cursor=&limit=`: articles from the
 * sources the person follows, from every edition. Newest first by default,
 * and with `q`, only those whose title, summary, text, author or tags hold
 * every word (`author:` and `tag:` terms only that field, as NewsBlur's). With
 * `order=reads` or `order=saves`, ranked instead by how many people read or
 * saved each in the `window` (only counts, never who). 200 with `{self, next?,
 * items}`, 400 for a bad parameter, 401 when not signed in.
 */
export function createArticlesCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: signedIn(resolver),
    origin: (request) => appOrigins.of(request),
  }).on('GET', {
    list: true,
    headers: { 'Cache-Control': 'private, no-cache' },
    handle: async ({ request, caller: uid }): Promise<ArticlePage> => {
      const { query, trending } = decodeQuery(request);
      const repo = services();
      return trending
        ? trendingPage(repo, uid, trending)
        : searchPage(repo, uid, query);
    },
  });
}

/** The article-collection controller bound to the production resolver. */
export const articlesCollection = createArticlesCollection();

/**
 * `GET /api/articles/:id`: one article with its text. 200, 404 when there is no
 * such article among the sources the person follows (or the id cannot name
 * one), 401 when not signed in.
 */
export function createArticleItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: signedIn(resolver) }).on('GET', {
    missing: 'article',
    headers: { 'Cache-Control': 'private, no-cache' },
    view: (article: Article) => articleDetailResource(article),
    handle: async ({ caller: uid, request }): Promise<Article | undefined> => {
      const id = parseFeedId(idOf(request));
      if (id === undefined) {
        return undefined;
      }
      const db = getDatabase();
      const article = await dataServices(db).models.feeds.getArticle(uid, id);
      return article && withText(db, article);
    },
  });
}

/** The article-item controller bound to the production resolver. */
export const articleItem = createArticleItem();

/** The `{id}` of `/api/articles/{id}/...`: the segment before the last. */
function articleIdOf(request: Request): number | undefined {
  const segments = new URL(request.url).pathname.split('/');
  return parseFeedId(segments.at(-2) ?? '');
}

/** How many similar stories `/similar` lists. */
const SIMILAR = 10;

/** How many stories `/similar?scope=all` lists. */
const MAX_DISCOVERED = 5;

/** Where `/similar` looks: the person's own sources, or every source (discover). */
type SimilarScope = 'followed' | 'all';

/** A similar story from any source, saying whether the person follows it. */
export interface DiscoveredArticleResource extends ArticleResource {
  readonly source_url: string;
  readonly followed: boolean;
}

/** The API's view of a story found by discover. */
export function discoveredArticleResource(
  found: DiscoveredArticle,
): DiscoveredArticleResource {
  return {
    ...articleResource(found.article),
    source_url: found.source_url,
    followed: found.followed,
  };
}

/** The `scope` of a `/similar` request, or the 400 for a bad one. */
function similarScope(request: Request): SimilarScope {
  const params = new URL(request.url).searchParams;
  const scope = params.get('scope') ?? 'followed';
  const named = scope === 'followed' || scope === 'all' ? scope : undefined;
  const errors = [
    ...new Set(params.keys())
      .values()
      .filter((key) => key !== 'scope')
      .map((key) => `${key}: not a parameter of this list.`),
    ...(named === undefined ? ['scope: followed or all.'] : []),
  ];
  if (errors.length > 0 || named === undefined) {
    throw ApiError.badRequest('The request is not valid.', errors);
  }
  return named;
}

/**
 * `GET /api/articles/:id/similar?scope`: the stories most like this one, best
 * first, as one page with no next. With `scope=followed` (the default) up to
 * ten from the sources the person follows (NewsBlur's more-like-this); with
 * `scope=all` up to five from any source (NewsBlur's discover), each saying
 * whether the person follows its source. 400 for a bad scope, 404 when there
 * is no such article among the sources the person follows, 401 when not
 * signed in.
 */
export function createSimilarArticles(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: signedIn(resolver),
    origin: (request) => appOrigins.of(request),
  }).on('GET', {
    list: true,
    headers: { 'Cache-Control': 'private, no-cache' },
    handle: async ({
      request,
      caller: uid,
    }): Promise<{
      items: readonly unknown[];
    }> => {
      const scope = similarScope(request);
      const id = articleIdOf(request);
      const repo = services();
      const article =
        id === undefined
          ? undefined
          : await repo.models.feeds.getArticle(uid, id);
      if (!article) {
        throw ApiError.notFound('article');
      }
      if (scope === 'all') {
        const discovered =
          (await repo.models.reading.discoverArticles(
            uid,
            article.id,
            MAX_DISCOVERED,
          )) ?? [];
        return {
          items: discovered.map((item) => discoveredArticleResource(item)),
        };
      }
      const similar = await repo.models.feeds.similarArticles(
        uid,
        article,
        SIMILAR,
      );
      return { items: similar.map((item) => articleResource(item)) };
    },
  });
}

/** The similar-articles controller bound to the production resolver. */
export const similarArticles = createSimilarArticles();

/**
 * `POST /api/articles/:id/extractions`: fetch the article's page again now and
 * keep its text afresh (NewsBlur's forced original text). An extraction is not
 * stored apart from the article, so the answer is the article, 200. 404 when
 * there is no such article among the sources the person follows, 401/403 when
 * not signed in or cross-site.
 */
export function createArticleExtractions(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({ auth: signedIn(resolver) }).on('POST', {
    missing: 'article',
    headers: { 'Cache-Control': 'no-store' },
    view: (article: Article) => articleDetailResource(article),
    handle: async ({ caller: uid, request }): Promise<Article | undefined> => {
      const id = articleIdOf(request);
      if (id === undefined) {
        return undefined;
      }
      const db = getDatabase();
      const article = await dataServices(db).models.feeds.getArticle(uid, id);
      return article && withText(db, article, true);
    },
  });
}

/** The extractions controller bound to the production resolver. */
export const articleExtractions = createArticleExtractions();
