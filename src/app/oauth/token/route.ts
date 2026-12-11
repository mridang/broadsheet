/**
 * @packageDocumentation
 *
 * `POST /oauth/token`: the path assistants used to exchange a code or a refresh
 * token. It is answered by Better Auth's token endpoint under `/api/auth`.
 */
import { forwardToAuth } from '@/domain/auth/legacy-paths';

export const dynamic = 'force-dynamic';

export const POST = async (request: Request): Promise<Response> =>
  forwardToAuth(request, '/oauth2/token');
