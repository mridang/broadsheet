/**
 * @packageDocumentation
 *
 * The app's services, built once from the Worker's settings and its database.
 * Routes and pages ask here rather than building their own, so the sign-in
 * instance and the MCP protocol server are shared by every request in a Worker.
 */

import { appOrigins, runtime } from '@/lib/cloudflare';
import { AuthService } from '@/domain/auth/service';
import { refreshSource } from '@/domain/scraping/index';
import { getDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/data';
import type { Database } from '@/domain/db/client';
import type { Data } from '@/domain/data';

/** The services of the app. */
export interface Services extends Data {
  /** Sign-in, sessions and the OAuth server. */
  readonly auth: AuthService;
}

/** The services, and the settings they were built from. */
const built = new WeakMap<object, Services>();

/**
 * Build the services from the database and the settings of the Worker.
 *
 * @param env - the Worker's settings
 * @param db - the database
 * @returns the services
 */
function build(env: CloudflareEnv, db: Database): Services {
  const data = dataServices(db, env, {
    refresh: async (source) => refreshSource(db, env, source),
  });
  const auth = new AuthService({
    seeds: data.seedDefaults,
    db,
    config: {
      secret: env.SESSION_SECRET,
      google: {
        clientId: env.GOOGLE_OAUTH_CLIENT_ID,
        clientSecret: env.GOOGLE_OAUTH_CLIENT_SECRET,
      },
    },
    origins: appOrigins,
    fetcher: async (input, init) => fetch(input, init),
  });
  return { auth, ...data };
}

/**
 * The app's services. Built the first time, and again only when the Worker's
 * settings change (a test that swaps them gets fresh services).
 *
 * @returns the services
 */
export function services(): Services {
  const env = runtime.env();
  const existing = built.get(env);
  if (existing) {
    return existing;
  }
  const made = build(env, getDatabase());
  built.set(env, made);
  return made;
}

export { dataServices, type Data } from '@/domain/data';
