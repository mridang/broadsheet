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
import { ClassifierService } from '@/domain/modules/classifier';
import { ClusteringService } from '@/domain/modules/clustering';
import { PromptsService } from '@/domain/modules/prompts';
import { PushRepository, PushService } from '@/domain/modules/push';
import { WebhooksRepository, WebhooksService } from '@/domain/modules/webhooks';
import { MIN_TITLE_LENGTH, TitlesService } from '@/domain/modules/titles';
import { DAILY_LIMITS, usageDay } from '@/domain/assistant';
import {
  ClusterArticles,
  CountFeedVerdicts,
  FeedsReadModel,
  NoteActivity,
  OutboundReadModel,
  ReadingReadModel,
} from '@/domain/workflows';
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
  readonly classifier: ClassifierService;
  readonly clustering: ClusteringService;
  readonly prompts: PromptsService;
  readonly push: PushService;
  readonly webhooks: WebhooksService;
  readonly noteActivity: NoteActivity;
  readonly clusterArticles: ClusterArticles;
  readonly countFeedVerdicts: CountFeedVerdicts;
  /** Reads that join the tables of more than one module (see `AGENTS.md`). */
  readonly models: {
    readonly feeds: FeedsReadModel;
    readonly reading: ReadingReadModel;
    readonly outbound: OutboundReadModel;
  };
}

/**
 * Build the data services over a database. The only place that builds them.
 *
 * @param db - the database
 * @returns the data services
 */
export function dataServices(
  db: Database,
  env: { readonly AI?: Pick<Ai, 'run'> } = {},
): Data {
  const filters = new FiltersService(new FiltersRepository(db));
  const articles = new ArticlesService(new ArticlesRepository(db));
  const assistant = new AssistantService(new AssistantRepository(db));
  const notifications = new NotificationsService(
    new NotificationsRepository(db),
  );
  const classifier = new ClassifierService();
  const clustering = new ClusteringService({
    titles: new TitlesService(),
    minTitleLength: MIN_TITLE_LENGTH,
  });
  const models = {
    feeds: new FeedsReadModel(db),
    reading: new ReadingReadModel(db),
    outbound: new OutboundReadModel(db),
  };
  return {
    identity: new IdentityService(new IdentityRepository(db)),
    preferences: new PreferencesService(new PreferencesRepository(db)),
    sources: new SourcesService(new SourcesRepository(db)),
    tokens: new TokensService(new TokensRepository(db)),
    subscriptions: new SubscriptionsService(new SubscriptionsRepository(db)),
    articles,
    reading: new ReadingService(new ReadingRepository(db)),
    filters,
    editions: new EditionsService(new EditionsRepository(db)),
    assistant,
    notifications,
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
    classifier,
    clustering,
    prompts: new PromptsService({
      ai: () => {
        if (!env.AI) {
          throw new Error('Workers AI is not bound.');
        }
        return env.AI;
      },
      usage: {
        remaining: async (userId) =>
          Math.max(
            0,
            DAILY_LIMITS.classifier -
              (await assistant.usageSince(
                userId,
                'classifier',
                usageDay(new Date()).since,
              )),
          ),
        record: async (userId) => assistant.recordUsage(userId, 'classifier'),
      },
      feeds: models.feeds,
      scores: filters,
    }),
    push: new PushService(new PushRepository(db)),
    webhooks: new WebhooksService(new WebhooksRepository(db)),
    noteActivity: new NoteActivity(notifications),
    clusterArticles: new ClusterArticles(clustering, models.feeds, articles),
    countFeedVerdicts: new CountFeedVerdicts(
      models.reading,
      filters,
      classifier,
    ),
    models,
  };
}
