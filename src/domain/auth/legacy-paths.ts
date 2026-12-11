/**
 * @packageDocumentation
 *
 * The paths this app served before Better Auth owned sign-in and the OAuth
 * server. Provider consoles and connected assistants still hold them, so each
 * one hands its request to Better Auth under `/api/auth`, with the same method,
 * headers and body. Nothing here decides anything: Better Auth answers.
 */
import { services } from '@/domain/services';

/** Where Better Auth serves its endpoints. */
export const AUTH_BASE_PATH = '/api/auth';

/** Answers a request the way Better Auth's handler does. */
export type AuthHandler = (request: Request) => Promise<Response>;

/**
 * Hand a request to a handler under another path on the same origin.
 *
 * @param handler - the handler that answers, such as Better Auth's
 * @param request - the request as it arrived
 * @param path - the path to send it to, relative to `/api/auth`
 * @returns the handler's answer
 */
export async function forwardTo(
  handler: AuthHandler,
  request: Request,
  path: string,
): Promise<Response> {
  const url = new URL(request.url);
  const target = new URL(`${AUTH_BASE_PATH}${path}${url.search}`, url.origin);
  return handler(new Request(target, request));
}

/**
 * Hand a request to this app's Better Auth instance under another path.
 *
 * @param request - the request as it arrived
 * @param path - the path to send it to, relative to `/api/auth`
 * @returns Better Auth's answer
 */
export async function forwardToAuth(
  request: Request,
  path: string,
): Promise<Response> {
  return forwardTo(
    async (forwarded) => services().auth.instance.handler(forwarded),
    request,
    path,
  );
}
