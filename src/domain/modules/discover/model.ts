/**
 * @packageDocumentation
 *
 * What a discovered feed looks like: the kind of site it came from, the feed
 * address that was found, and the Google News topics a feed can follow. These
 * are plain values, so the route handlers can send them as they are.
 */

/** The kind of site a feed address belongs to. */
export type Platform =
  | 'substack'
  | 'medium'
  | 'ghost'
  | 'buttondown'
  | 'beehiiv'
  | 'convertkit'
  | 'revue'
  | 'youtube'
  | 'google-news'
  | 'direct'
  | 'generic';

/**
 * A feed found for an address. `feed_url` is the address to follow, and
 * `title` is a name for the feed when one can be read from the address.
 */
export interface Conversion {
  readonly feed_url: string;
  readonly platform: Platform;
  readonly title?: string;
}

/** A Google News topic: its name and the id its feed is built from. */
export interface NewsTopic {
  readonly id: string;
  readonly name: string;
  readonly topicKey: string;
}

/** Google News' own sections, with the keys their topic feeds use. */
export const GOOGLE_NEWS_TOPICS: readonly NewsTopic[] = [
  {
    id: 'WORLD',
    name: 'World',
    topicKey: 'CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx1YlY4U0FtVnVHZ0pWVXlnQVAB',
  },
  {
    id: 'NATION',
    name: 'Nation',
    topicKey: 'CAAqIggKIhxDQkFTRHdvSkwyMHZNRFY2TVdZeUVnSmxiaWdBUAE',
  },
  {
    id: 'BUSINESS',
    name: 'Business',
    topicKey: 'CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx6TVdZU0FtVnVHZ0pWVXlnQVAB',
  },
  {
    id: 'TECHNOLOGY',
    name: 'Technology',
    topicKey: 'CAAqJggKIiBDQkFTRWdvSUwyMHZNRGRqTVhZU0FtVnVHZ0pWVXlnQVAB',
  },
  {
    id: 'ENTERTAINMENT',
    name: 'Entertainment',
    topicKey: 'CAAqJggKIiBDQkFTRWdvSUwyMHZNREpxYW5RU0FtVnVHZ0pWVXlnQVAB',
  },
  {
    id: 'SPORTS',
    name: 'Sports',
    topicKey: 'CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp1ZEdvU0FtVnVHZ0pWVXlnQVAB',
  },
  {
    id: 'SCIENCE',
    name: 'Science',
    topicKey: 'CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp0Y1RjU0FtVnVHZ0pWVXlnQVAB',
  },
  {
    id: 'HEALTH',
    name: 'Health',
    topicKey: 'CAAqIQgKIhtDQkFTRGdvSUwyMHZNR3QwTlRFU0FtVnVLQUFQAQ',
  },
];

/** What a Google News feed is built from: a search or a topic, in a language and region. */
export interface NewsFeedRequest {
  readonly query?: string;
  readonly topic?: string;
  readonly language?: string;
  readonly region?: string;
}

/** A source like one the person follows, with its newest headlines. */
export interface SimilarSource extends SourceSuggestion {
  readonly stories: readonly {
    readonly id: number;
    readonly title: string | null;
  }[];
}

/** A source other readers like this person follow, and how many of them do. */
export interface SourceSuggestion {
  readonly id: number;
  readonly url: string;
  readonly title: string | null;
  readonly followers: number;
}
