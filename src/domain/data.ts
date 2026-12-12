/**
 * @packageDocumentation
 *
 * The data services: one service per module, and the read models that join
 * modules. Kept apart from `services.ts` so code the sign-in service reaches
 * (account setup, the scrape) can build them without importing the sign-in
 * service back. `services.ts` is still the only place a request gets them.
 */

import { IdentityRepository, IdentityService } from '@/domain/modules/identity';
import {
  PreferencesRepository,
  PreferencesService,
} from '@/domain/modules/preferences';
import { TokensRepository, TokensService } from '@/domain/modules/tokens';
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
import {
  NotificationsRepository,
  NotificationsService,
} from '@/domain/modules/notifications';
import { TopicsService } from '@/domain/modules/topics';
import { DiscoverService } from '@/domain/modules/discover';
import { PodcastsService } from '@/domain/modules/podcasts';
import { BrandService, SITE_URL } from '@/domain/modules/brand';
import { RulesService } from '@/domain/modules/rules';
import { PlayerRepository, PlayerService } from '@/domain/modules/player';
import { SharesRepository, SharesService } from '@/domain/modules/shares';
import { WebsubRepository, WebsubService } from '@/domain/modules/websub';
import { FeedsReadModel, ReadingReadModel } from '@/domain/workflows';
import type { Database } from '@/domain/db/client';

/** The data services of the app: one per module, and the reads that join modules. */
export interface Data {
  readonly identity: IdentityService;
  readonly preferences: PreferencesService;
  readonly sources: SourcesService;
  readonly tokens: TokensService;
  readonly subscriptions: SubscriptionsService;
  readonly articles: ArticlesService;
  readonly reading: ReadingService;
  readonly filters: FiltersService;
  readonly editions: EditionsService;
  readonly assistant: AssistantService;
  readonly notifications: NotificationsService;
  readonly topics: TopicsService;
  readonly discover: DiscoverService;
  readonly podcasts: PodcastsService;
  readonly brand: BrandService;
  readonly rules: RulesService;
  readonly player: PlayerService;
  readonly shares: SharesService;
  readonly websub: WebsubService;
  /** Reads that join the tables of more than one module (see `AGENTS.md`). */
  readonly models: {
    readonly feeds: FeedsReadModel;
    readonly reading: ReadingReadModel;
  };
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
    tokens: new TokensService(new TokensRepository(db)),
    subscriptions: new SubscriptionsService(new SubscriptionsRepository(db)),
    articles: new ArticlesService(new ArticlesRepository(db)),
    reading: new ReadingService(new ReadingRepository(db)),
    filters: new FiltersService(new FiltersRepository(db)),
    editions: new EditionsService(new EditionsRepository(db)),
    assistant: new AssistantService(new AssistantRepository(db)),
    notifications: new NotificationsService(new NotificationsRepository(db)),
    topics: new TopicsService(),
    discover: new DiscoverService(),
    podcasts: new PodcastsService(),
    brand: new BrandService(),
    rules: new RulesService(),
    player: new PlayerService(new PlayerRepository(db)),
    shares: new SharesService(new SharesRepository(db)),
    websub: new WebsubService(new WebsubRepository(db), {
      siteUrl: SITE_URL,
      fetcher: async (url, init) => fetch(url, init),
    }),
    models: {
      feeds: new FeedsReadModel(db),
      reading: new ReadingReadModel(db),
    },
  };
}
