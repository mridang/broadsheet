/**
 * @packageDocumentation
 *
 * Discovering sources: `GET /api/feeds/suggestions` lists the sources that
 * people who share a source with the caller also follow (co-subscription),
 * leaving out the ones the caller follows already. Following one is
 * `POST /api/feeds` with its `url`. After NewsBlur's discover, one feed has
 * its own similar sources (`GET /api/feeds/{id}/similar`, with their newest
 * headlines); an article's similar stories from any source are
 * `GET /api/articles/{id}/similar?scope=all` (see `api/articles`).
 */

import { Api, ApiError } from '@/lib/api';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { parentIdOf } from '@/domain/api/answers';
import { parseFeedId } from '@/domain/api/feed-resource';
import { getDatabase } from '@/domain/db/client';
import { Repository } from '@/domain/repository';
import type { CurrentUserResolver } from '@/domain/api/auth';
import type { SimilarSource, SourceSuggestion } from '@/domain/repository';

/** How many suggestions a list holds at most. */
export const MAX_SUGGESTIONS = 10;

/** A suggested source on the wire. */
export interface SuggestionResource {
  readonly url: string;
  readonly title?: string;
  /** How many of the people who share a source with the caller follow this one. */
  readonly followers: number;
}

/** The API's view of a suggested source. */
export function suggestionResource(
  suggestion: SourceSuggestion,
): SuggestionResource {
  return {
    url: suggestion.url,
    ...(suggestion.title ? { title: suggestion.title } : {}),
    followers: suggestion.followers,
  };
}

/**
 * `GET /api/feeds/suggestions`: up to {@link MAX_SUGGESTIONS} sources, most
 * shared first, as a single page. 401 when not signed in.
 */
export function createSuggestionsCollection(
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
    handle: async ({ caller }) => {
      const suggestions = await new Repository(getDatabase()).suggestSources(
        caller.uid,
        MAX_SUGGESTIONS,
      );
      return { items: suggestions.map((item) => suggestionResource(item)) };
    },
  });
}

/** The suggestions controller bound to the production resolver. */
export const suggestionsCollection = createSuggestionsCollection();

/** How many similar sources or stories a list holds at most. */
export const MAX_SIMILAR = 5;

/** A headline of a similar source, linking to its page. */
export interface HeadlineResource {
  readonly article_id: string;
  readonly title?: string;
  readonly href: string;
}

/** A source like one of the caller's feeds, with its newest headlines. */
export interface SimilarSourceResource extends SuggestionResource {
  readonly stories: readonly HeadlineResource[];
}

/** The API's view of a similar source. */
export function similarSourceResource(
  source: SimilarSource,
): SimilarSourceResource {
  return {
    ...suggestionResource(source),
    stories: source.stories.map((s) => ({
      article_id: String(s.id),
      ...(s.title ? { title: s.title } : {}),
      href: `/article/${s.id}`,
    })),
  };
}

/** No-cache, for a personal list. */
const PERSONAL = { 'Cache-Control': 'private, no-cache' };

/**
 * `GET /api/feeds/:id/similar`: up to {@link MAX_SIMILAR} sources that people
 * who follow this feed's source also follow, and the caller does not, each
 * with its newest headlines, five a page by default (`limit`, `cursor`). 404 when the feed is not the
 * caller's, 401 when not signed in.
 */
export function createSimilarFeeds(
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
    headers: PERSONAL,
    handle: async ({ request, caller, page }) => {
      const id = parseFeedId(parentIdOf(request));
      if (id === undefined) {
        throw ApiError.notFound('feed');
      }
      const all = await new Repository(getDatabase()).similarSources(
        caller.uid,
        id,
        MAX_SIMILAR_SOURCES,
      );
      if (!all) {
        throw ApiError.notFound('feed');
      }
      const limit = new URL(request.url).searchParams.has('limit')
        ? page.limit
        : MAX_SIMILAR;
      const start = page.after ? Number(page.after.key) : 0;
      const items = all.slice(start, start + limit);
      return {
        items: items.map((item) => similarSourceResource(item)),
        next:
          start + limit < all.length
            ? { key: String(start + limit), id: String(start + limit) }
            : undefined,
      };
    },
  });
}

/** How many similar sources are ranked before paging through them. */
const MAX_SIMILAR_SOURCES = 50;

/** The similar-feeds controller bound to the production resolver. */
export const similarFeeds = createSimilarFeeds();
