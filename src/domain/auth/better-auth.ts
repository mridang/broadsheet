/**
 * @packageDocumentation
 *
 * This app's sign-in and OAuth server: the values the shared OAuth library
 * (`@/lib/oauth`) is configured with. People sign in with Google; assistants
 * connect through the OAuth server, whose scopes and protected resource are
 * the MCP endpoint's. The app's own `users` row is linked to a sign-in user by
 * `app_user_id`, and is made the first time that person is seen signed in
 * (see `UserRepository.linkedUserFor`).
 */

import { OAuth } from '@/lib/oauth';
import { SCOPE_READ, SCOPE_WRITE } from '@/domain/mcp/app';
import { SITE_NAME, SITE_URL } from '@/domain/site';
import { authTables } from './schema';
import type { OAuthInstance, OAuthProvider } from '@/lib/oauth';
import type { Database } from '@/domain/db/client';
import type { ClientMetadataClient } from './client-metadata';

/** Where the MCP endpoint is: the resource an access token is issued for. */
export const MCP_RESOURCE = `${SITE_URL}/mcp`;

/** The extra columns of a sign-in user: the link to the app's own row. */
const USER_FIELDS = {
  appUserId: { type: 'number', required: false, input: false },
} as const;

/**
 * Where Google sends people back after consent: the path registered with
 * Google, which the app's own route hands to Better Auth.
 */
export const GOOGLE_CALLBACK = '/auth/callback';

/**
 * The Google provider as Better Auth should use it: the callback is the path
 * registered with Google, so the consent screen returns to this app's route.
 *
 * @param google - the provider's client id and secret
 * @returns the provider, with its callback URL set
 */
export function googleProvider(google: OAuthProvider): OAuthProvider {
  return { ...google, redirectURI: `${SITE_URL}${GOOGLE_CALLBACK}` };
}

/** The auth instance of this app. */
export type Auth = OAuthInstance<typeof USER_FIELDS>;

/** What sign-in is set up with: the secret that signs sessions and the provider. */
export interface AuthConfig {
  /** The secret that signs sessions and tokens. */
  readonly secret: string;
  /** Signing in with Google. */
  readonly google: OAuthProvider;
}

/** Build the OAuth configuration of this app. */
function build(
  db: Database,
  config: Readonly<AuthConfig>,
  metadata: ClientMetadataClient,
): Auth {
  return new OAuth({
    name: SITE_NAME,
    baseUrl: SITE_URL,
    secret: config.secret,
    database: db,
    schema: authTables,
    providers: { google: googleProvider(config.google) },
    trustedProviders: ['google'],
    scopes: ['openid', SCOPE_READ, SCOPE_WRITE],
    // Assistants register themselves at /api/auth/oauth2/register, as they did at /oauth/register.
    dynamicClientRegistration: true,
    resource: MCP_RESOURCE,
    pages: { login: '/login', consent: '/oauth/consent' },
    clientMetadata: {
      fetchResource: metadata.fetchResource,
      profile: 'mcp-2026-07-28',
    },
    userFields: USER_FIELDS,
  }).instance;
}

/** Sign-in, sessions and the OAuth server, all from Better Auth. */
export class BetterAuth {
  readonly #db: Database;
  readonly #config: AuthConfig;
  readonly #metadata: ClientMetadataClient;
  #built: Auth | undefined;

  /**
   * Make the service.
   *
   * @param db - the database
   * @param config - what sign-in is set up with
   * @param metadata - reads the metadata documents of connecting apps
   */
  public constructor(
    db: Database,
    config: Readonly<AuthConfig>,
    metadata: ClientMetadataClient,
  ) {
    this.#db = db;
    this.#config = config;
    this.#metadata = metadata;
  }

  /** The Better Auth instance, built the first time it is asked for. */
  public get instance(): Auth {
    this.#built ??= build(this.#db, this.#config, this.#metadata);
    return this.#built;
  }

  /**
   * The headers of `source` that a route response should carry: its cookies.
   * Better Auth answers an API call with `Set-Cookie` headers, and the route
   * that made the call puts them on the response it sends.
   *
   * @param source - the library's response
   * @returns headers holding only the cookies
   */
  public cookiesOf(source: Response): Headers {
    const headers = new Headers(source.headers);
    headers.delete('content-type');
    headers.delete('content-length');
    return headers;
  }
}
