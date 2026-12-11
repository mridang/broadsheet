/**
 * @packageDocumentation
 *
 * Server-side helpers to resolve the signed-in user in Server Components (the
 * pages behind sign-in). Identity comes from Better Auth's session cookie. They
 * only add the one thing a service must not read itself, the request's headers
 * from Next.js, and hand the rest to the auth service.
 */

import { headers } from 'next/headers';

import { services } from '@/domain/services';
import type { User } from '@/domain/auth';

/**
 * The request headers of a page render.
 *
 * @returns the headers
 */
export async function getRequestHeaders(): Promise<Headers> {
  return headers();
}

/**
 * The user for the current request, or null when not signed in or the session
 * was ended.
 *
 * @param requestHeaders - the request's headers, for callers outside a page render
 * @returns the user
 */
export async function getCurrentUser(
  requestHeaders?: Headers,
): Promise<User | null> {
  const source = requestHeaders ?? (await getRequestHeaders());
  return services().auth.currentUser(source);
}

/**
 * The signed-in user's id from the session alone.
 *
 * @param requestHeaders - the request's headers, for callers outside a page render
 * @returns the id
 */
export async function getSessionUid(
  requestHeaders?: Headers,
): Promise<number | null> {
  const source = requestHeaders ?? (await getRequestHeaders());
  return services().auth.sessionUid(source);
}

/**
 * Like {@link getSessionUid}, but also confirms the session has not been ended.
 *
 * @param requestHeaders - the request's headers, for callers outside a page render
 * @returns the id
 */
export async function getLiveSessionUid(
  requestHeaders?: Headers,
): Promise<number | null> {
  const source = requestHeaders ?? (await getRequestHeaders());
  return services().auth.liveSessionUid(source);
}
