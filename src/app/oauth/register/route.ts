/**
 * @packageDocumentation
 *
 * `POST /oauth/register`: the path assistants used for dynamic client
 * registration. It is answered by Better Auth's registration endpoint under
 * `/api/auth`. `OPTIONS` is the CORS preflight browser-based assistants send.
 */
import { forwardToAuth } from '@/domain/auth/legacy-paths';

export const dynamic = 'force-dynamic';

export const POST = async (request: Request): Promise<Response> =>
  forwardToAuth(request, '/oauth2/register');

/** The CORS preflight, answered here so no browser is refused before the POST. */
export const OPTIONS = (): Response =>
  new Response(null, {
    status: 204,
    headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    },
  });
