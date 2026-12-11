/**
 * @packageDocumentation
 *
 * The signed-in person's listening player as a REST resource: NewsBlur's
 * playback state, media queue and history in one document.
 */

import { Api, ApiError } from '@/lib/api';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { parsePlayerInput, playerResource } from '@/domain/api/player-resource';
import { getDatabase } from '@/domain/db/client';
import { PlayerRepository } from '@/domain/player';
import type { CurrentUserResolver } from '@/domain/api/auth';

/**
 * `GET /api/users/self/player`: the person's rate, current story and
 * position, queue and history (the empty player when they never listened).
 *
 * `PUT /api/users/self/player` {rate, current, queue, history}: replace it.
 * 200 with what is stored; 400/415 for a bad body.
 *
 * `DELETE /api/users/self/player`: forget it. 204, or 404 when there was none.
 *
 * All answer 401/403 when not signed in or cross-site.
 */
export function createPlayerItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  })
    .on('GET', {
      handle: async ({ caller }) =>
        new PlayerRepository(getDatabase()).get(caller),
      view: playerResource,
    })
    .on('PUT', {
      input: parsePlayerInput,
      body: {
        notObject: 'The player must be a JSON object.',
        invalid: 'The player is not valid.',
      },
      handle: async ({ input, caller }) => {
        await new PlayerRepository(getDatabase()).put(caller, input);
        return input;
      },
      view: playerResource,
    })
    .on('DELETE', {
      handle: async ({ caller }) => {
        if (!(await new PlayerRepository(getDatabase()).clear(caller))) {
          throw ApiError.notFound('player');
        }
      },
    });
}

/** The player controller bound to the production resolver. */
export const playerItem = createPlayerItem();
