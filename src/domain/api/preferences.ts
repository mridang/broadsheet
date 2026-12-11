/**
 * @packageDocumentation
 *
 * The preferences API as a REST resource over `@/lib/api`: reading and changing
 * what the signed-in person chose about clustering and the editor's note. The
 * resource is edited in place, so it carries an `ETag` and a change may name it
 * in `If-Match`.
 */

import {
  parsePreferenceChanges,
  preferencesResource,
  sourceSection,
} from '@/domain/api/preference-resource';
import { Api, ApiError } from '@/lib/api';
import {
  lazyCookieResolver,
  liveUid,
  requestCookieResolver,
} from '@/domain/api/auth';
import { Repository } from '@/domain/repository';
import { getDatabase } from '@/domain/db/client';
import type { Parsed } from '@/lib/endpoint';
import type { Preferences } from '@/domain/repository';
import type { CurrentUserResolver } from '@/domain/api/auth';

/** Check a change to the preferences, in the shape the API checks a body in. */
function checkChanges(
  body: Readonly<Record<string, unknown>>,
): Parsed<Partial<Preferences>> {
  const check = parsePreferenceChanges(body);
  return check.ok ? { ok: true, value: check.changes } : check;
}

/** The preferences resource: read it, or change some of it. */
export function createPreferencesItem(
  resolver: CurrentUserResolver = lazyCookieResolver(),
) {
  const headers = { 'Cache-Control': 'private, no-cache' };
  return new Api<number>({
    auth: { authenticate: async (request) => liveUid(request, resolver) },
  })
    .on('GET', {
      handle: async ({ caller }) =>
        new Repository(getDatabase()).getPreferences(caller),
      view: preferencesResource,
      etag: true,
      headers,
    })
    .on('PATCH', {
      input: checkChanges,
      body: {
        notObject: 'The change must be a JSON object.',
        invalid: 'The change is not valid.',
      },
      precondition: async ({ caller }) =>
        preferencesResource(
          await new Repository(getDatabase()).getPreferences(caller),
        ),
      handle: async ({ input: changes, caller }) => {
        const repo = new Repository(getDatabase());
        const section =
          changes.briefing_sources === undefined
            ? undefined
            : sourceSection(changes.briefing_sources);
        if (
          section !== undefined &&
          !(await repo.getSection(caller, section))
        ) {
          throw ApiError.badRequest('The change is not valid.', [
            'briefing.sources: no such section.',
          ]);
        }
        return repo.updatePreferences(caller, changes);
      },
      view: preferencesResource,
      etag: true,
      headers,
    });
}

/** The preferences controller bound to the production resolver. */
export const preferencesItem = createPreferencesItem();
