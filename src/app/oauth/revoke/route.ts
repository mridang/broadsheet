/**
 * @packageDocumentation
 *
 * `POST /oauth/revoke`: the path assistants used to revoke a token. It is
 * answered by Better Auth's revoke endpoint under `/api/auth`.
 */
import { forwardToAuth } from '@/domain/auth/legacy-paths';

export const dynamic = 'force-dynamic';

export const POST = async (request: Request): Promise<Response> =>
  forwardToAuth(request, '/oauth2/revoke');
