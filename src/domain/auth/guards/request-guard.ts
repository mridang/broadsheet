/**
 * @packageDocumentation
 *
 * The two refusals a route makes before it does anything for its caller: a
 * cross-site request, and a caller who is not signed in. Both answer with a
 * problem document, so a route can return them as they are.
 */

import { NextResponse } from 'next/server';

import { appOrigins } from '@/lib/cloudflare';
import { services } from '@/domain/services';
import { SameOriginPolicy } from './same-origin';
import type { User } from '@/domain/modules/identity';

/**
 * A problem document with the given status and type.
 *
 * @param status - 401 or 403
 * @param type - the problem type
 * @param title - the problem title
 * @param detail - what went wrong
 * @returns the response
 */
function refusal(
  status: 401 | 403,
  type: string,
  title: string,
  detail: string,
): NextResponse {
  return NextResponse.json(
    { type, title, status, detail },
    {
      status,
      headers: {
        'Content-Type': 'application/problem+json',
        'Cache-Control': 'no-store',
      },
    },
  );
}

/**
 * The refusal for a cross-site request, or undefined when the request is same-origin.
 *
 * @param request - the request
 * @returns the 403, or undefined
 */
export function crossSiteRefusal(request: Request): NextResponse | undefined {
  return new SameOriginPolicy(appOrigins.of(request)).allows(request.headers)
    ? undefined
    : refusal(
        403,
        '/problems/forbidden',
        'Forbidden',
        'Cross-site requests are not allowed.',
      );
}

/** The caller: a signed-in person, or the response refusing them. */
export type Caller =
  | { readonly ok: true; readonly user: User }
  | { readonly ok: false; readonly response: NextResponse };

/**
 * The signed-in caller of a request, or the refusal to send back.
 *
 * @param request - the request
 * @returns the caller
 */
export async function requireSignedIn(request: Request): Promise<Caller> {
  const refused = crossSiteRefusal(request);
  if (refused) {
    return { ok: false, response: refused };
  }
  const user = await services().auth.currentUser(request.headers);
  return user
    ? { ok: true, user }
    : {
        ok: false,
        response: refusal(
          401,
          '/problems/unauthorized',
          'Unauthorized',
          'Sign in first.',
        ),
      };
}
