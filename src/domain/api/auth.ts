/**
 * @packageDocumentation
 *
 * Who a route's caller is, for the API. A route asks for the signed-in person
 * (or their id) and gets either the answer or the problem response to send
 * back: a 401 when nobody is signed in, a 403 for a cross-site write. The
 * resolver that reads the session is injectable, so tests can stand in for it.
 */

import { problems } from '@/lib/api/problems';
import { appOrigins, runtime } from '@/lib/cloudflare';
import { SameOriginPolicy } from '@/domain/auth/guards/same-origin';
import { services } from '@/domain/services';
import type { User } from '@/domain/modules/identity';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** How a route learns who is calling: the person's id, a live id, or the person. */
export interface CurrentUserResolver {
  currentUid(request: Request): Promise<number | null>;
  currentLiveUid(request: Request): Promise<number | null>;
  currentUser(request: Request): Promise<User | null>;
}

/** Reads the caller from the sign-in session on the request. */
export const requestCookieResolver: CurrentUserResolver = {
  async currentUid(request) {
    return services().auth.sessionUid(request.headers);
  },
  async currentLiveUid(request) {
    return services().auth.liveSessionUid(request.headers);
  },
  async currentUser(request) {
    return services().auth.currentUser(request.headers);
  },
};

/**
 * The production cookie resolver, read when it is called rather than when the
 * module loads: API modules call this in a default parameter at load time, and
 * the services they reach can load those same modules again.
 */
export function lazyCookieResolver(): CurrentUserResolver {
  return {
    currentUid: async (request) => requestCookieResolver.currentUid(request),
    currentLiveUid: async (request) =>
      requestCookieResolver.currentLiveUid(request),
    currentUser: async (request) => requestCookieResolver.currentUser(request),
  };
}

/** The outcome of checking a caller: who they are, or the response to send back. */
export type Auth<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly response: Response };

/** Whether a request is a cross-site write, which is refused before anything else. */
function crossSite(request: Request): boolean {
  return (
    !SAFE_METHODS.has(request.method) &&
    !new SameOriginPolicy(appOrigins.of(request)).allows(request.headers)
  );
}

/** Runs the cross-site check, then the identity check, and reports which failed. */
async function authenticate<T>(
  request: Request,
  identify: () => Promise<T | null>,
): Promise<Auth<T>> {
  if (crossSite(request)) {
    return {
      ok: false,
      response: problems.forbidden('Cross-site requests are not allowed.'),
    };
  }
  const caller = await identify();
  return caller === null
    ? { ok: false, response: problems.unauthorized() }
    : { ok: true, value: caller };
}

/** The caller's id, or the 401 or 403 to answer with. */
export async function requireUid(
  request: Request,
  resolver: CurrentUserResolver = lazyCookieResolver(),
): Promise<Auth<number>> {
  return authenticate(request, async () => resolver.currentUid(request));
}

/** The caller's id with the session checked live, or the 401 or 403 to answer with. */
export async function requireLiveUid(
  request: Request,
  resolver: CurrentUserResolver = lazyCookieResolver(),
): Promise<Auth<number>> {
  return authenticate(request, async () => resolver.currentLiveUid(request));
}

/** The caller, or the 401 or 403 to answer with. */
export async function requireUser(
  request: Request,
  resolver: CurrentUserResolver = lazyCookieResolver(),
): Promise<Auth<User>> {
  return authenticate(request, async () => resolver.currentUser(request));
}

/** Throws the response to send back when the outcome is a refusal. */
function orThrow<T>(auth: Auth<T>): T {
  if (!auth.ok) {
    throw auth.response;
  }
  return auth.value;
}

/** The caller's live id, noting their activity; throws the refusal response otherwise. */
export async function liveUid(
  request: Request,
  resolver: CurrentUserResolver = lazyCookieResolver(),
): Promise<number> {
  const uid = orThrow(await requireLiveUid(request, resolver));
  runtime.runInBackground(
    Promise.resolve().then(async () => services().noteActivity.run(uid)),
  );
  return uid;
}

/** The caller as a person; throws the refusal response otherwise. */
export async function sessionUser(
  request: Request,
  resolver: CurrentUserResolver = lazyCookieResolver(),
): Promise<User> {
  return orThrow(await requireUser(request, resolver));
}
