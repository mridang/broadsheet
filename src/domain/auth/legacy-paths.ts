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

/** The CORS headers the token and revoke endpoints have always sent, so browser-based assistants can call them. */
export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
} as const;

/**
 * The CORS preflight of a path that browser-based assistants call across origins.
 *
 * @returns an empty 204 answer carrying the CORS headers
 */
export function preflight(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

/**
 * Like {@link forwardToAuth}, for a path browser-based assistants call across
 * origins: Better Auth's answer keeps its status, body and headers, plus the CORS headers.
 *
 * @param request - the request as it arrived
 * @param path - the path to send it to, relative to `/api/auth`
 * @returns Better Auth's answer, with the CORS headers
 */
export async function forwardToAuthWithCors(
  request: Request,
  path: string,
): Promise<Response> {
  const answer = await forwardToAuth(request, path);
  const headers = new Headers(answer.headers);
  headers.set(
    'Access-Control-Allow-Origin',
    CORS_HEADERS['Access-Control-Allow-Origin'],
  );
  headers.set(
    'Access-Control-Allow-Methods',
    CORS_HEADERS['Access-Control-Allow-Methods'],
  );
  headers.set(
    'Access-Control-Allow-Headers',
    CORS_HEADERS['Access-Control-Allow-Headers'],
  );
  return new Response(answer.body, {
    status: answer.status,
    statusText: answer.statusText,
    headers,
  });
}
