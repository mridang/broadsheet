/**
 * The topics a new reader can pick starter feeds from.
 *
 * GET /api/topics → 200 {self, items}.
 */

import { Api } from '@/lib/api';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { TOPICS } from '@/domain/topics';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** The topics API; a signed-in person may read it, with the topics cached for an hour. */
export function createTopicsCollection(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  }).on('GET', {
    list: true,
    handle: () => ({ items: TOPICS }),
    headers: { 'Cache-Control': 'private, max-age=3600' },
  });
}

export const topicsCollection = createTopicsCollection();
