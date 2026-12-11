/**
 * @packageDocumentation
 *
 * The app's services, built once from the Worker's settings and its database.
 * Routes and pages ask here rather than building their own, so the sign-in
 * instance and the MCP protocol server are shared by every request in a Worker.
 */

import { appOrigins, runtime } from '@/lib/cloudflare';
import { AuthService } from '@/domain/auth/service';
import { getDatabase } from '@/domain/db/client';
import { IdentityRepository, IdentityService } from '@/domain/modules/identity';
import {
  PreferencesRepository,
  PreferencesService,
} from '@/domain/modules/preferences';
import { SourcesRepository, SourcesService } from '@/domain/modules/sources';
import {
  SubscriptionsRepository,
  SubscriptionsService,
} from '@/domain/modules/subscriptions';
import { ArticlesRepository, ArticlesService } from '@/domain/modules/articles';
import { ReadingRepository, ReadingService } from '@/domain/modules/reading';
import { FiltersRepository, FiltersService } from '@/domain/modules/filters';
import { EditionsRepository, EditionsService } from '@/domain/modules/editions';
import {
  AssistantRepository,
  AssistantService,
} from '@/domain/modules/assistant';
import { FeedsReadModel, ReadingReadModel } from '@/domain/workflows';
import type { Database } from '@/domain/db/client';

/** The data services of the app: one per module, and the reads that join modules. */
export interface Data {
  readonly identity: IdentityService;
  readonly preferences: PreferencesService;
  readonly sources: SourcesService;
  readonly subscriptions: SubscriptionsService;
  readonly articles: ArticlesService;
  readonly reading: ReadingService;
  readonly filters: FiltersService;
  readonly editions: EditionsService;
  readonly assistant: AssistantService;
  /** Reads that join the tables of more than one module (see `AGENTS.md`). */
  readonly models: {
    readonly feeds: FeedsReadModel;
    readonly reading: ReadingReadModel;
  };
}

/** The services of the app. */
export interface Services extends Data {
  /** Sign-in, sessions and the OAuth server. */
  readonly auth: AuthService;
}

/**
 * Build the data services over a database. The only place that builds them.
 *
 * @param db - the database
 * @returns the data services
 */
export function dataServices(db: Database): Data {
  return {
    identity: new IdentityService(new IdentityRepository(db)),
    preferences: new PreferencesService(new PreferencesRepository(db)),
    sources: new SourcesService(new SourcesRepository(db)),
    subscriptions: new SubscriptionsService(new SubscriptionsRepository(db)),
    articles: new ArticlesService(new ArticlesRepository(db)),
    reading: new ReadingService(new ReadingRepository(db)),
    filters: new FiltersService(new FiltersRepository(db)),
    editions: new EditionsService(new EditionsRepository(db)),
    assistant: new AssistantService(new AssistantRepository(db)),
    models: {
      feeds: new FeedsReadModel(db),
      reading: new ReadingReadModel(db),
    },
  };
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
  const auth = new AuthService({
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
  return { auth, ...dataServices(db) };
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
