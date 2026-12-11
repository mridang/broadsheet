/**
 * @packageDocumentation
 *
 * `GET /auth/callback`: where Google sends the browser back after consent. This
 * is the path registered with Google, so Better Auth's Google callback answers
 * it.
 */
import { forwardToAuth } from '@/domain/auth/legacy-paths';

export const dynamic = 'force-dynamic';

export const GET = async (request: Request): Promise<Response> =>
  forwardToAuth(request, '/callback/google');
