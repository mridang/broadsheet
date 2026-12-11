/**
 * @packageDocumentation
 *
 * `POST /oauth/token`: the path assistants used to exchange a code or a refresh
 * token. It is answered by Better Auth's token endpoint under `/api/auth`, with
 * the CORS headers and preflight that browser-based assistants need.
 */
import { forwardToAuthWithCors, preflight } from '@/domain/auth/legacy-paths';

export const dynamic = 'force-dynamic';

export const POST = async (request: Request): Promise<Response> =>
  forwardToAuthWithCors(request, '/oauth2/token');

export const OPTIONS = (): Response => preflight();
