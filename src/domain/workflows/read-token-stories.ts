/**
 * @packageDocumentation
 *
 * The stories a feed token names, as Atom entries: a person's saves (optionally
 * one tag), the saves with highlights, a saved search, one section, or the
 * edition with the feed filter applied. A token whose search or section has
 * gone names nothing, and the workflow says so with undefined. It changes no
 * state: the reads come from the feeds, reading, outbound, filters and
 * subscriptions services, the feed filter from the tokens service and the
 * highlight text from the atom service.
 */

import { rfc3339 } from '@/domain/api/feed-resource';
import { verdict } from '@/domain/render/tiers';
import type { HeadingsService } from '@/domain/modules/headings';
import type { AtomEntry, AtomService } from '@/domain/modules/atom';
import type { FiltersService } from '@/domain/modules/filters';
import type { FeedToken, TokensService } from '@/domain/modules/tokens';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';
import type { ArticleSummary } from '@/domain/modules/articles';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { OutboundReadModel } from '@/domain/workflows/read-models/outbound';
import type { ReadingReadModel } from '@/domain/workflows/read-models/reading';

const WHEN_PATTERN = /^\d{4}-\d{2}-\d{2}$/u;
const WHEN_PATTERN_2 = /\.\d{3}Z$/u;

/** A stored time as RFC 3339, or `fallback`. */
function when(stored: string | null | undefined, fallback: string): string {
  if (!stored) {
    return fallback;
  }
  if (WHEN_PATTERN.test(stored)) {
    return `${stored}T00:00:00Z`;
  }
  const parsed = rfc3339(stored) ?? new Date(stored).toISOString();
  return Number.isNaN(Date.parse(parsed))
    ? fallback
    : parsed.replace(WHEN_PATTERN_2, 'Z');
}

/** One story as an entry. */
function entryOf(
  article: ArticleSummary,
  origin: string,
  updated: string,
  extra: Pick<AtomEntry, 'content' | 'categories'> = {},
): AtomEntry {
  return {
    id: `${origin}/article/${article.id}`,
    title: article.title || article.url,
    url: article.url,
    updated,
    summary: article.summary || undefined,
    source: article.source || undefined,
    ...extra,
  };
}

/**
 * The feed's title and entries for what the token shows, or undefined when the
 * token names something that is gone (a saved search or a section).
 */
async function contentOf(
  reader: ReadTokenStories,
  token: FeedToken,
  origin: string,
  now: string,
): Promise<{ title: string; site?: string; entries: AtomEntry[] } | undefined> {
  if (token.scope === 'saves') {
    const listed = await reader.reading.listSaves(
      token.user_id,
      token.tag ?? undefined,
    );
    const saves = listed.slice(0, 100);
    const bodies = await reader.outbound.bodies(saves.map((s) => s.article.id));
    return {
      title: token.tag ? `Saved: ${token.tag}` : 'Saved stories',
      site: token.tag
        ? `${origin}/saved?tag=${encodeURIComponent(token.tag)}`
        : `${origin}/saved`,
      entries: saves.map((s) =>
        entryOf(s.article, origin, when(s.saved_at, now), {
          content: bodies.get(s.article.id),
          categories: s.tags,
        }),
      ),
    };
  }
  if (token.scope === 'highlights') {
    const saved = await reader.reading.listSaves(token.user_id);
    const marked = saved.filter((s) => s.highlights?.length).slice(0, 100);
    return {
      title: 'Highlights',
      site: `${origin}/saved`,
      entries: marked.map((s) =>
        entryOf(s.article, origin, when(s.saved_at, now), {
          content: reader.atom.highlightsText(
            s.highlights ?? [],
            s.notes ?? null,
          ),
          categories: s.tags,
        }),
      ),
    };
  }
  if (token.scope === 'search') {
    const search =
      token.search_id === null
        ? undefined
        : await reader.filters.getSearch(token.user_id, token.search_id);
    if (!search) {
      return undefined;
    }
    const found = await reader.feeds.searchArticles(token.user_id, {
      q: search.query,
      ...(search.feed_id === null ? {} : { feed: search.feed_id }),
      limit: 100,
    });
    return {
      title: `Search: ${search.query}`,
      entries: found
        .slice(0, 100)
        .map((a) => entryOf(a, origin, when(a.published_at || a.edition, now))),
    };
  }
  const section =
    token.scope === 'section' && token.section_id !== null
      ? await reader.headings.getSection(token.user_id, token.section_id)
      : undefined;
  if (token.scope === 'section' && !section) {
    return undefined;
  }
  const title = section?.name ?? 'Today’s edition';
  const training =
    token.filter === 'all'
      ? []
      : await reader.filters.listClassifiers(token.user_id);
  const edition = await reader.outbound.editionStories(
    token.user_id,
    token.scope === 'section' ? (token.section_id ?? undefined) : undefined,
  );
  const stories = edition.filter((a) =>
    reader.tokens.keeps(token.filter, verdict(a, training)),
  );
  const bodies = await reader.outbound.bodies(stories.map((a) => a.id));
  return {
    title: token.filter === 'focus' ? `${title} (focus)` : title,
    entries: stories.map((a) =>
      entryOf(a, origin, when(a.published_at || a.edition, now), {
        content: bodies.get(a.id),
      }),
    ),
  };
}

/** Reads the stories a feed token names, as the feed's title, site link and entries. */
export class ReadTokenStories {
  /**
   * @param tokens - the tokens service, which keeps the feed filters
   * @param filters - the filters service, which holds saved searches and the person's training
   * @param subscriptions - the subscriptions service, which finds a section
   * @param feeds - the feeds read model, which searches the person's stories
   * @param reading - the reading read model, which lists the person's saves
   * @param outbound - the outbound read model, which reads an edition's stories and bodies
   * @param atom - the atom service, which writes the highlight text
   */
  constructor(
    readonly tokens: TokensService,
    readonly filters: FiltersService,
    readonly subscriptions: SubscriptionsService,
    readonly feeds: FeedsReadModel,
    readonly reading: ReadingReadModel,
    readonly outbound: OutboundReadModel,
    readonly atom: AtomService,
    readonly headings: HeadingsService,
  ) {}

  /**
   * What a token shows: its title, the site page the feed links to, and its
   * entries, in the order the stores return them. Undefined when the token
   * names a saved search or section that has gone.
   *
   * @param token - the feed token, already found by its hash
   * @param origin - the site's origin, which entry links are built from
   * @param stamp - the moment of the request, in RFC 3339, which dates undated entries
   * @returns the feed's content, or undefined when the token names nothing
   */
  async read(
    token: FeedToken,
    origin: string,
    stamp: string,
  ): Promise<
    { title: string; site?: string; entries: AtomEntry[] } | undefined
  > {
    return contentOf(this, token, origin, stamp);
  }
}
