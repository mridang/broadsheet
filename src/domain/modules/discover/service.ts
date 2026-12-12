/**
 * @packageDocumentation
 *
 * Finding feeds, after NewsBlur's discover: turning a newsletter, blog or
 * YouTube channel address into its feed, and building a Google News feed for
 * a search or a topic. Nothing here touches the database or the network; the
 * route handlers in `app/_api/discover` do.
 */

import { GOOGLE_NEWS_TOPICS } from '@/domain/modules/discover/model';
import type {
  Conversion,
  NewsFeedRequest,
} from '@/domain/modules/discover/model';

const TITLED_PATTERN = /[-_]+/gu;
const TITLED_PATTERN_2 = /\b\w/gu;
const LOOKS_LIKE_FEED_PATTERN =
  /\/(feed|rss|atom)(\/|\.xml)?$|\.(xml|rss|atom)$/iu;
const CONVERT_TO_FEED_PATTERN = /^[a-z][\w+.-]*:\/\//iu;
const CONVERT_TO_FEED_PATTERN_2 = /^https?:\/\//iu;
const CONVERT_TO_FEED_PATTERN_3 = /^@/u;
const CONVERT_TO_FEED_PATTERN_4 = /^UC[\w-]{22}$/u;
const GOOGLE_NEWS_FEED_PATTERN = /^[a-z]{2}(-[A-Za-z]{2,4})?$/u;
const GOOGLE_NEWS_FEED_PATTERN_2 = /^[A-Z]{2}$/u;

/**
 * Finds the feed behind an address someone typed, or behind a Google News
 * search or topic. It holds no state and needs nothing from the database, so
 * one instance serves every request.
 */
export class DiscoverService {
  /** A name from an address segment: dashes to spaces, each word capitalised. */
  titled(slug: string): string {
    return slug
      .replaceAll(TITLED_PATTERN, ' ')
      .replaceAll(TITLED_PATTERN_2, (c) => c.toUpperCase())
      .trim();
  }

  /** Whether an address already looks like a feed. */
  looksLikeFeed(url: string): boolean {
    return LOOKS_LIKE_FEED_PATTERN.test(url);
  }

  /** Drops the trailing slashes; same as `.replace(/\/+$/, '')`, in linear time. */
  trimTrailingSlashes(text: string): string {
    const last = Array.from(
      { length: text.length },
      (_, offset) => text.length - 1 - offset,
    ).find((position) => text.codePointAt(position) !== 47);
    return text.slice(0, (last ?? -1) + 1);
  }

  /**
   * The feed of a newsletter, blog or YouTube channel address, after
   * NewsBlur's conversion: Substack, Medium, Ghost, Buttondown, Beehiiv,
   * ConvertKit and Revue by their own rules; a YouTube channel (`/channel/UC…`)
   * as its videos feed; a feed address as it is; anything else with `/feed`
   * added. Undefined for a non-`http(s)` address.
   *
   * @param input - the address as the person typed it, with or without a scheme
   * @returns the feed found, or undefined
   */
  convertToFeed(input: string): Conversion | undefined {
    const text = input.trim();
    if (
      CONVERT_TO_FEED_PATTERN.test(text) &&
      !CONVERT_TO_FEED_PATTERN_2.test(text)
    ) {
      return undefined;
    }
    const target = CONVERT_TO_FEED_PATTERN_2.test(text)
      ? text
      : `https://${text}`;
    if (!URL.canParse(target)) {
      return undefined;
    }
    const url = new URL(target);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      return undefined;
    }
    const host = url.hostname.toLowerCase();
    const base = this.trimTrailingSlashes(`${url.origin}${url.pathname}`);
    const [first = '', second = ''] = url.pathname.split('/').filter(Boolean);
    if (host.endsWith('.substack.com')) {
      const name = host.slice(0, -'.substack.com'.length);
      return {
        feed_url: `https://${name}.substack.com/feed`,
        platform: 'substack',
        title: this.titled(name),
      };
    }
    if (host === 'medium.com' || host.endsWith('.medium.com')) {
      if (host !== 'medium.com') {
        return { feed_url: `${url.origin}/feed`, platform: 'medium' };
      }
      if (!first) {
        return undefined;
      }
      return {
        feed_url: `https://medium.com/feed/${first}`,
        platform: 'medium',
        title: this.titled(first.replace(CONVERT_TO_FEED_PATTERN_3, '')),
      };
    }
    if (host.endsWith('.ghost.io') || url.pathname.includes('/ghost/')) {
      return {
        feed_url: `${url.origin}/rss/`,
        platform: 'ghost',
      };
    }
    if (host === 'buttondown.email' || host === 'buttondown.com') {
      if (!first) {
        return undefined;
      }
      return {
        feed_url: `https://buttondown.com/${first}/rss`,
        platform: 'buttondown',
        title: this.titled(first),
      };
    }
    if (host.endsWith('.beehiiv.com')) {
      return { feed_url: `${url.origin}/feed`, platform: 'beehiiv' };
    }
    if (host.endsWith('.ck.page') || host.endsWith('convertkit.com')) {
      return { feed_url: `${base}/rss`, platform: 'convertkit' };
    }
    if (host.endsWith('getrevue.co') || host.endsWith('revue.co')) {
      const name = first === 'profile' ? second : first;
      if (!name) {
        return undefined;
      }
      return {
        feed_url: `https://www.getrevue.co/profile/${name}/feed`,
        platform: 'revue',
        title: this.titled(name),
      };
    }
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
      if (first === 'channel' && CONVERT_TO_FEED_PATTERN_4.test(second)) {
        return {
          feed_url: `https://www.youtube.com/feeds/videos.xml?channel_id=${second}`,
          platform: 'youtube',
        };
      }
      const list = url.searchParams.get('list');
      if (first === 'playlist' && list) {
        return {
          feed_url: `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(list)}`,
          platform: 'youtube',
        };
      }
      return undefined;
    }
    if (this.looksLikeFeed(base)) {
      return { feed_url: base, platform: 'direct' };
    }
    return { feed_url: `${base}/feed`, platform: 'generic' };
  }

  /**
   * The Google News feed for a topic (one of `GOOGLE_NEWS_TOPICS`) or a
   * search, in a language (`en`) and region (`US`). Undefined when neither a
   * known topic nor a query is given, or the language or region is not a code.
   *
   * @param request - the search or topic, with the language and region
   * @returns the feed, or undefined
   */
  googleNewsFeed(request: NewsFeedRequest): Conversion | undefined {
    const language = request.language ?? 'en';
    const region = (request.region ?? 'US').toUpperCase();
    if (
      !GOOGLE_NEWS_FEED_PATTERN.test(language) ||
      !GOOGLE_NEWS_FEED_PATTERN_2.test(region)
    ) {
      return undefined;
    }
    const where = `hl=${language}&gl=${region}&ceid=${region}:${language}`;
    const topic = GOOGLE_NEWS_TOPICS.find(
      (t) => t.id === request.topic?.toUpperCase(),
    );
    if (topic) {
      return {
        feed_url: `https://news.google.com/rss/topics/${topic.topicKey}?${where}`,
        platform: 'google-news',
        title: `Google News - ${topic.name}`,
      };
    }
    const query = request.query?.trim();
    if (!query) {
      return undefined;
    }
    return {
      feed_url: `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${where}`,
      platform: 'google-news',
      title: `Google News - ${query}`,
    };
  }
}
