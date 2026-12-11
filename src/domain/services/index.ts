/**
 * @packageDocumentation
 *
 * The app's services, built once from the Worker's settings and its database.
 * Routes and pages ask here rather than building their own, so the sign-in
 * instance and the MCP protocol server are shared by every request in a Worker.
 */

import { appOrigins, runtime } from '@/lib/cloudflare';
import { AuthService } from '@/domain/auth/service';
import { McpService } from '@/domain/mcp/service';
import { getDatabase } from '@/domain/db/client';
import type { Database } from '@/domain/db/client';

/** The services of the app. */
export interface Services {
  /** Sign-in, sessions and the OAuth server. */
  readonly auth: AuthService;
  /** The MCP endpoint the assistants call. */
  readonly mcp: McpService;
}

/** The services, and the settings they were built from. */
interface Built {
  readonly env: CloudflareEnv;
  readonly services: Services;
}

let built: Built | undefined;

/**
 * Build the services from the database and the settings of the Worker.
 *
 * @param env - the Worker's settings
 * @param db - the database
 * @returns the services
 */
function build(env: CloudflareEnv, db: Database): Services {
  const auth = new AuthService({
      db,
      config: {
        secret: env.SESSION_SECRET ?? '',
        google: {
          clientId: env.GOOGLE_OAUTH_CLIENT_ID ?? '',
          clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET ?? '',
        },
      },
      origins: appOrigins,
      fetcher: (input, init) => fetch(input, init),
  });
  return { auth, mcp: new McpService({ auth }) };
}

/**
 * The app's services. Built the first time, and again only when the Worker's
 * settings change (a test that swaps them gets fresh services).
 *
 * @returns the services
 */
export function services(): Services {
  const env = runtime.env();
  if (built?.env !== env) {
    built = { env, services: build(env, getDatabase()) };
  }
  return built.services;
}
