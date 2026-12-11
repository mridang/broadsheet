/**
 * @packageDocumentation
 *
 * `POST /oauth/revoke`: the path assistants used to revoke a token. It is
 * answered by Better Auth's revoke endpoint under `/api/auth`, with the CORS
 * headers and preflight that browser-based assistants need.
 */
import { forwardToAuthWithCors, preflight } from '@/domain/auth/legacy-paths';

export const dynamic = 'force-dynamic';

export const POST = async (request: Request): Promise<Response> =>
  forwardToAuthWithCors(request, '/oauth2/revoke');

export const OPTIONS = (): Response => preflight();
