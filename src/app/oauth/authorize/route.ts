/**
 * @packageDocumentation
 *
 * `GET /oauth/authorize`: the path assistants used to start an authorization.
 * It is answered by Better Auth's authorize endpoint under `/api/auth`.
 */
import { forwardToAuth } from '@/domain/auth/legacy-paths';

export const dynamic = 'force-dynamic';

export const GET = async (request: Request): Promise<Response> =>
  forwardToAuth(request, '/oauth2/authorize');
