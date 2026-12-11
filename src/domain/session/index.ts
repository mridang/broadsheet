/**
 * @packageDocumentation
 *
 * Who is signed in, as a Server Component or a route sees them: the helpers that
 * read the request's headers from Next.js and hand the session to the auth
 * service. They are apart from `auth` because they import `next/headers`.
 */

export {
  getCurrentUser,
  getLiveSessionUid,
  getRequestHeaders,
  getSessionUid,
} from './current-user';
