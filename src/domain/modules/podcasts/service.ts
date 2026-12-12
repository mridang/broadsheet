/**
 * @packageDocumentation
 *
 * Reading the answers of iTunes Search for podcasts: the podcasts that have a
 * feed, with the name, author, artwork, genre, episode count and link the
 * search page shows. Nothing here touches the database or the network; the
 * route handler in `app/_api/discover` fetches the answer and hands it in.
 */

import { isObject } from '@/domain/shared/json';
import type { Podcast } from '@/domain/modules/podcasts/model';

/** A string member, or undefined. */
function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

/**
 * Reads the podcast search. It holds no state, so one instance serves every
 * request, and a caller keeps what it returns.
 */
export class PodcastsService {
  /**
   * The podcasts in an iTunes Search answer that have a feed. An answer of
   * another shape, or an entry without a feed, is left out rather than failing
   * the whole list.
   *
   * @param body - the parsed JSON answer of iTunes Search
   * @returns the podcasts, in the order the answer gave them
   */
  podcastsFrom(body: unknown): Podcast[] {
    const results = isObject(body) ? body['results'] : undefined;
    if (!Array.isArray(results)) {
      return [];
    }
    return results.flatMap((raw: unknown) => {
      const r = isObject(raw) ? raw : {};
      const feed = asString(r['feedUrl']);
      if (!feed) {
        return [];
      }
      const episodes = r['trackCount'];
      return [
        {
          name: asString(r['collectionName']) ?? feed,
          ...(asString(r['artistName'])
            ? { author: asString(r['artistName']) }
            : {}),
          ...(asString(r['artworkUrl100'])
            ? { artwork: asString(r['artworkUrl100']) }
            : {}),
          feed_url: feed,
          ...(asString(r['primaryGenreName'])
            ? { genre: asString(r['primaryGenreName']) }
            : {}),
          ...(typeof episodes === 'number' ? { episodes } : {}),
          ...(asString(r['collectionViewUrl'])
            ? { link: asString(r['collectionViewUrl']) }
            : {}),
        },
      ];
    });
  }
}
