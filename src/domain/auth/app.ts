/**
 * @packageDocumentation
 *
 * This app's sign-in settings that the shared sign-in code is configured
 * with: where people land, and the one provider they sign in with.
 */

import { SITE_NAME, SITE_URL } from '@/domain/modules/brand';

/** Name of the app, as sign-in pages and the OAuth consent screen show it. */
export const APP_NAME: string = SITE_NAME;

/** The public origin of the app, which sign-in and the OAuth server are served from. */
export const APP_ORIGIN: string = SITE_URL;

/** Where someone lands after signing in, unless they came from somewhere specific. */
export const LANDING_PATH = '/feeds';

/** Where someone lands when signing in failed, with a fixed flag rather than any detail. */
export const SIGN_IN_FAILED_PATH = '/login?error=auth';

/** Name of the session cookie Better Auth sets. */
export const SESSION_COOKIE = '__Secure-better-auth.session_token';
