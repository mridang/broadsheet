/**
 * @packageDocumentation
 *
 * Finding feeds for what a person types: the feed behind a newsletter, blog or
 * YouTube channel address, and a Google News feed for a search or a topic. It
 * reads no table and makes no network call, so it has no repository; the
 * podcast search lives in `modules/podcasts`.
 *
 * @example
 * ```ts
 * const discover = new DiscoverService();
 * const feed = discover.convertToFeed('https://jane.substack.com');
 * // { feed_url: 'https://jane.substack.com/feed', platform: 'substack', title: 'Jane' }
 * const news = discover.googleNewsFeed({ query: 'rust', language: 'en' });
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { GOOGLE_NEWS_TOPICS } from '@/domain/modules/discover/model';
export type {
  Conversion,
  NewsFeedRequest,
  NewsTopic,
  Platform,
} from '@/domain/modules/discover/model';
export type { DiscoverPorts } from '@/domain/modules/discover/ports';
export { DiscoverService } from '@/domain/modules/discover/service';
export type {
  SimilarSource,
  SourceSuggestion,
} from '@/domain/modules/discover/model';
