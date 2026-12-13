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
import { IssuesRepository, IssuesService } from '@/domain/modules/issues';
import { NotesRepository, NotesService } from '@/domain/modules/notes';
import { HeadingsRepository, HeadingsService } from '@/domain/modules/headings';
import {
  RecommendationsRepository,
  RecommendationsService,
} from '@/domain/modules/recommendations';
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
import { BrandService, SITE_TITLE, SITE_URL } from '@/domain/modules/brand';
import { RulesService } from '@/domain/modules/rules';
import { PlayerRepository, PlayerService } from '@/domain/modules/player';
import { SharesRepository, SharesService } from '@/domain/modules/shares';
import { SharedStoriesReadModel } from '@/domain/workflows/read-models/shares';
import { NotificationsReadModel } from '@/domain/workflows/read-models/notifications';
import { WebsubService } from '@/domain/modules/websub';
import { ClassifierService } from '@/domain/modules/classifier';
import {
  coverageBoost,
  hostOf,
  formatEdition,
  verdict,
  weight,
} from '@/domain/render/tiers';
import { ClusteringService } from '@/domain/modules/clustering';
import { EmbeddingsService } from '@/domain/modules/embeddings';
import { PromptsService } from '@/domain/modules/prompts';
import { PushRepository, PushService } from '@/domain/modules/push';
import { WebhooksRepository, WebhooksService } from '@/domain/modules/webhooks';
import { MIN_TITLE_LENGTH, TitlesService } from '@/domain/modules/titles';
import { ImportsRepository, ImportsService } from '@/domain/modules/imports';
import { CadenceService } from '@/domain/modules/cadence';
import { DAILY_LIMITS, UsageService } from '@/domain/modules/usage';
import { UsageRepository } from '@/domain/modules/usage/repository';
import { AnswersRepository } from '@/domain/modules/answers/repository';
import { AnswersService } from '@/domain/modules/answers';
import { ArchiveService } from '@/domain/modules/archive';
import { InferenceService } from '@/domain/modules/inference';
import { AgentService } from '@/domain/modules/agent';
import { AudienceService } from '@/domain/modules/audience';
import { NoticesService } from '@/domain/modules/notices';
import { AtomService } from '@/domain/modules/atom';
import { CappedPost } from '@/domain/outbound/post';
import { SectionsService } from '@/domain/modules/sections';
import { BriefingService, StoryLength } from '@/domain/modules/briefing';
import { ComposerService } from '@/domain/modules/composer';
import { SchedulesService } from '@/domain/modules/schedules';
import { RiversRepository, RiversService } from '@/domain/modules/rivers';
import {
  AnswerTurn,
  BriefingFor,
  BuildCandidates,
  ClusterArticles,
  ComposeLayout,
  CountFeedVerdicts,
  DeliverStory,
  DeliverWebhooks,
  EditionIssueFor,
  EditionPick,
  EnsurePublicUser,
  FeedsReadModel,
  FetchSources,
  FrontPageRivers,
  GatherExtraSections,
  ImportFeeds,
  IssueArticles,
  IssueFor,
  LayOutIssues,
  ListDueBriefings,
  ListRiverChoices,
  ListRiverStories,
  NoteActivity,
  NotifyNewStories,
  NotifyReaders,
  OutboundReadModel,
  OwnsRiverTarget,
  PromptMatches,
  PublishEditionIssue,
  PublishIssue,
  PushToBrowsers,
  ReadBriefingSources,
  ReadTokenStories,
  ReadingReadModel,
  RunDailyScrape,
  SeedDefaults,
  SendBriefingReady,
  SendIssueReady,
  SendNotificationEmail,
  ServeFeed,
  StartBriefings,
  StoredEditionIssue,
  StoredIssue,
  WarmFeeds,
  WriteDueBriefings,
  WriteScheduledBriefing,
} from '@/domain/workflows';
import type { FeedRefresh } from '@/domain/workflows';
import type { PromptUsage } from '@/domain/modules/prompts';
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
  readonly notes: NotesService;
  readonly headings: HeadingsService;
  readonly recommendations: RecommendationsService;
  readonly issues: IssuesService;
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
  readonly embeddings: EmbeddingsService;
  readonly prompts: PromptsService;
  readonly push: PushService;
  readonly webhooks: WebhooksService;
  readonly noteActivity: NoteActivity;
  readonly clusterArticles: ClusterArticles;
  readonly countFeedVerdicts: CountFeedVerdicts;
  readonly sections: SectionsService;
  readonly briefing: BriefingService;
  readonly composer: ComposerService;
  readonly schedules: SchedulesService;
  readonly rivers: RiversService;
  readonly briefingFor: BriefingFor;
  readonly buildCandidates: BuildCandidates;
  readonly composeLayout: ComposeLayout;
  readonly editionIssueFor: EditionIssueFor;
  readonly editionPick: EditionPick;
  readonly frontPageRivers: FrontPageRivers;
  readonly gatherExtraSections: GatherExtraSections;
  readonly issueArticles: IssueArticles;
  readonly issueFor: IssueFor;
  readonly listRiverChoices: ListRiverChoices;
  readonly listRiverStories: ListRiverStories;
  readonly ownsRiverTarget: OwnsRiverTarget;
  readonly publishEditionIssue: PublishEditionIssue;
  readonly publishIssue: PublishIssue;
  readonly readBriefingSources: ReadBriefingSources;
  readonly storedEditionIssue: StoredEditionIssue;
  readonly storedIssue: StoredIssue;
  readonly writeScheduledBriefing: WriteScheduledBriefing;
  readonly usage: UsageService;
  readonly answerCache: AnswersRepository;
  readonly answers: AnswersService;
  readonly archive: ArchiveService;
  readonly inference: InferenceService;
  readonly agent: AgentService;
  readonly audience: AudienceService;
  readonly notices: NoticesService;
  readonly atom: AtomService;
  readonly answerTurn: AnswerTurn;
  readonly readTokenStories: ReadTokenStories;
  readonly serveFeed: ServeFeed;
  readonly pushToBrowsers: PushToBrowsers;
  readonly sendIssueReady: SendIssueReady;
  readonly sendBriefingReady: SendBriefingReady;
  readonly deliverWebhooks: DeliverWebhooks;
  readonly sendNotificationEmail: SendNotificationEmail;
  readonly deliverStory: DeliverStory;
  readonly promptMatches: PromptMatches;
  readonly notifyNewStories: NotifyNewStories;
  readonly imports: ImportsService;
  readonly cadence: CadenceService;
  readonly importFeeds: ImportFeeds;
  readonly seedDefaults: SeedDefaults;
  readonly ensurePublicUser: EnsurePublicUser;
  readonly startBriefings: StartBriefings;
  readonly writeDueBriefings: WriteDueBriefings;
  readonly scrapeDaily: RunDailyScrape;
  /** Reads that join the tables of more than one module (see `AGENTS.md`). */
  readonly models: {
    readonly feeds: FeedsReadModel;
    readonly reading: ReadingReadModel;
    readonly outbound: OutboundReadModel;
  };
}

/** What the workflows are built from. */
interface Base {
  readonly models: Data['models'];
  readonly filters: FiltersService;
  readonly articles: ArticlesService;
  readonly subscriptions: SubscriptionsService;
  readonly preferences: PreferencesService;
  readonly editions: EditionsService;
  readonly notes: NotesService;
  readonly headings: HeadingsService;
  readonly issues: IssuesService;
  readonly reading: ReadingService;
  readonly sections: SectionsService;
  readonly briefing: BriefingService;
  readonly composer: ComposerService;
  readonly schedules: SchedulesService;
  readonly rivers: RiversService;
  readonly prompts: PromptsService;
}

/**
 * Build the workflows over the module services they act on.
 *
 * @param base - the module services and read models
 * @returns the workflows
 */
function workflowServices(base: Base) {
  const {
    models,
    filters,
    articles,
    subscriptions,
    preferences,
    editions,
    notes,
    issues,
    headings,
    sections,
    briefing,
    composer,
    schedules,
    rivers,
    prompts,
  } = base;
  const readingService = base.reading;
  const reading = models.reading;

  const buildCandidates = new BuildCandidates(filters, reading, articles);
  const readBriefingSources = new ReadBriefingSources(
    subscriptions,
    models.feeds,
    headings,
  );
  const gatherExtraSections = new GatherExtraSections(
    sections,
    models.feeds,
    reading,
  );
  const issueArticles = new IssueArticles(articles);
  const composeLayout = new ComposeLayout(
    models.feeds,
    reading,
    filters,
    subscriptions,
    preferences,
    articles,
    headings,
  );
  const briefingFor = new BriefingFor(
    articles,
    sections,
    briefing,
    composer,
    buildCandidates,
    issueArticles,
  );
  const editionPick = new EditionPick(articles, readingService);
  const storedIssue = new StoredIssue(issues, sections);
  const storedEditionIssue = new StoredEditionIssue(editions, sections);
  const issueFor = new IssueFor(storedIssue, composeLayout);
  const editionIssueFor = new EditionIssueFor(
    storedEditionIssue,
    composeLayout,
    editionPick,
  );
  const ownsRiverTarget = new OwnsRiverTarget(
    models.feeds,
    subscriptions,
    filters,
    editions,
    headings,
  );
  const listRiverChoices = new ListRiverChoices(
    models.feeds,
    subscriptions,
    filters,
    editions,
    headings,
  );
  const listRiverStories = new ListRiverStories(
    rivers,
    ownsRiverTarget,
    models.feeds,
    reading,
    filters,
    editions,
    articles,
    editionIssueFor,
  );
  return {
    buildCandidates,
    readBriefingSources,
    gatherExtraSections,
    issueArticles,
    composeLayout,
    briefingFor,
    editionPick,
    storedIssue,
    storedEditionIssue,
    issueFor,
    editionIssueFor,
    ownsRiverTarget,
    listRiverChoices,
    listRiverStories,
    frontPageRivers: new FrontPageRivers(
      rivers,
      listRiverChoices,
      listRiverStories,
    ),
    publishIssue: new PublishIssue(
      prompts,
      composeLayout,
      preferences,
      issues,
      briefingFor,
    ),
    publishEditionIssue: new PublishEditionIssue(
      composeLayout,
      editionPick,
      preferences,
      editions,
      briefingFor,
    ),
    writeScheduledBriefing: new WriteScheduledBriefing(
      schedules,
      sections,
      briefing,
      composer,
      preferences,
      readBriefingSources,
      models.feeds,
      articles,
      notes,
      buildCandidates,
      gatherExtraSections,
    ),
  };
}

/** What the delivery and answer workflows are built from. */
interface Parts {
  readonly models: Data['models'];
  readonly headings: HeadingsService;
  readonly assistant: AssistantService;
  readonly reading: ReadingService;
  readonly tokens: TokensService;
  readonly filters: FiltersService;
  readonly subscriptions: SubscriptionsService;
  readonly notifications: NotificationsService;
  readonly identity: IdentityService;
  readonly push: PushService;
  readonly webhooks: WebhooksService;
  readonly prompts: PromptsService;
  readonly rules: RulesService;
  readonly promptUsage: PromptUsage;
  readonly usage: UsageService;
}

/**
 * Build the services and workflows that answer questions, serve feeds and
 * tell people about new stories.
 *
 * @param parts - the module services they act on
 * @returns the services and workflows
 */
function deliveryServices(parts: Parts) {
  const {
    models,
    headings,
    assistant,
    tokens,
    filters,
    notifications,
    rules,
    push,
    webhooks,
    prompts,
    promptUsage,
    subscriptions,
    identity,
    reading,
    usage,
  } = parts;
  const inference = new InferenceService();
  const agent = new AgentService({ inference });
  const archive = new ArchiveService();
  const audience = new AudienceService();
  const atom = new AtomService();
  const notices = new NoticesService({ name: SITE_TITLE, url: SITE_URL });
  const post = new CappedPost();
  const pushToBrowsers = new PushToBrowsers(push, post);
  const deliverWebhooks = new DeliverWebhooks(webhooks, post);
  const sendNotificationEmail = new SendNotificationEmail(notifications);
  const deliverStory = new DeliverStory(
    notifications,
    pushToBrowsers,
    sendNotificationEmail,
    deliverWebhooks,
    notices,
  );
  const promptMatches = new PromptMatches(prompts, rules, promptUsage);
  const readTokenStories = new ReadTokenStories(
    tokens,
    filters,
    subscriptions,
    models.feeds,
    models.reading,
    models.outbound,
    atom,
    headings,
  );
  return {
    answers: new AnswersService(),
    archive,
    inference,
    agent,
    audience,
    notices,
    atom,
    answerTurn: new AnswerTurn(
      assistant,
      reading,
      models.reading,
      agent,
      archive,
      usage,
    ),
    readTokenStories,
    serveFeed: new ServeFeed(tokens, readTokenStories, atom),
    pushToBrowsers,
    sendIssueReady: new SendIssueReady(pushToBrowsers, notices),
    sendBriefingReady: new SendBriefingReady(pushToBrowsers, notices),
    deliverWebhooks,
    sendNotificationEmail,
    deliverStory,
    promptMatches,
    notifyNewStories: new NotifyNewStories(
      notifications,
      identity,
      filters,
      rules,
      audience,
      deliverStory,
      promptMatches,
    ),
  };
}

/** What the lifecycle workflows are built from. */
interface Lifecycle {
  readonly models: Data['models'];
  readonly db: Database;
  readonly scrape: FeedRefresh;
  readonly subscriptions: SubscriptionsService;
  readonly preferences: PreferencesService;
  readonly editions: EditionsService;
  readonly notes: NotesService;
  readonly headings: HeadingsService;
  readonly schedules: SchedulesService;
  readonly sources: SourcesService;
  readonly notifications: NotificationsService;
  readonly identity: IdentityService;
  readonly clusterArticles: ClusterArticles;
  readonly notifyNewStories: NotifyNewStories;
  readonly publishIssue: PublishIssue;
  readonly publishEditionIssue: PublishEditionIssue;
  readonly sendIssueReady: SendIssueReady;
  readonly sendBriefingReady: SendBriefingReady;
  readonly writeScheduledBriefing: WriteScheduledBriefing;
}

/**
 * Build the workflows that start with a person, an import, a scrape or a
 * schedule.
 *
 * @param parts - the services and workflows they run
 * @returns the workflows
 */
function lifecycleServices(parts: Lifecycle) {
  const {
    models,
    subscriptions,
    editions,
    notes,
    headings,
    scrape,
    db,
    identity,
    preferences,
    schedules,
    writeScheduledBriefing,
    sendBriefingReady,
    sources,
    clusterArticles,
    notifications,
    notifyNewStories,
    publishIssue,
    sendIssueReady,
    publishEditionIssue,
  } = parts;
  const importFeeds = new ImportFeeds(subscriptions, models.feeds, headings);
  const warm = new WarmFeeds(scrape);
  return {
    imports: new ImportsService(new ImportsRepository(db), {
      importer: importFeeds,
    }),
    cadence: new CadenceService(),
    importFeeds,
    seedDefaults: new SeedDefaults(models.feeds, warm),
    ensurePublicUser: new EnsurePublicUser(identity, models.feeds, warm),
    startBriefings: new StartBriefings(
      new ListDueBriefings(subscriptions, preferences, schedules, notes),
    ),
    writeDueBriefings: new WriteDueBriefings(
      notes,
      writeScheduledBriefing,
      sendBriefingReady,
    ),
    scrapeDaily: new RunDailyScrape(
      new FetchSources(models.feeds, sources),
      clusterArticles,
      new NotifyReaders(notifications, notifyNewStories),
      new LayOutIssues(
        subscriptions,
        editions,
        publishIssue,
        sendIssueReady,
        publishEditionIssue,
      ),
    ),
  };
}

/** A scrape that fetches nothing, for callers that never seed a person's feeds. */
const NO_SCRAPE: FeedRefresh = { refresh: async () => ({ ok: false, n: 0 }) };

/**
 * Build the data services over a database. The only place that builds them.
 *
 * @param db - the database
 * @returns the data services
 */
/** The services of the modules this step split out, each over the same database. */
function ownedServices(db: Database) {
  return {
    notes: new NotesService(new NotesRepository(db)),
    issues: new IssuesService(new IssuesRepository(db)),
    headings: new HeadingsService(new HeadingsRepository(db)),
    recommendations: new RecommendationsService(
      new RecommendationsRepository(db),
    ),
  };
}

export function dataServices(
  db: Database,
  env: { readonly AI?: Pick<Ai, 'run'> } = {},
  scrape: FeedRefresh = NO_SCRAPE,
): Data {
  const filters = new FiltersService(new FiltersRepository(db));
  const articles = new ArticlesService(new ArticlesRepository(db));
  const assistant = new AssistantService(new AssistantRepository(db));
  const notifications = new NotificationsService(
    new NotificationsRepository(db),
    { reads: new NotificationsReadModel(db) },
  );
  const classifier = new ClassifierService({ verdict });
  const clustering = new ClusteringService({
    titles: new TitlesService(),
    minTitleLength: MIN_TITLE_LENGTH,
  });
  const embeddings = new EmbeddingsService();
  const models = {
    feeds: new FeedsReadModel(db),
    reading: new ReadingReadModel(db),
    outbound: new OutboundReadModel(db),
  };
  const sections = new SectionsService();
  const storyLength = new StoryLength();
  const briefing = new BriefingService({
    sections,
    scores: { weight, coverageBoost },
  });
  const composer = new ComposerService({
    ai: () => {
      if (!env.AI) {
        throw new Error('Workers AI is not bound.');
      }
      return env.AI;
    },
    sections,
    text: { words: (a) => storyLength.words(a), hostOf },
  });
  const schedules = new SchedulesService({
    format: { hostOf, formatEdition },
  });
  const rivers = new RiversService(new RiversRepository(db));
  const preferences = new PreferencesService(new PreferencesRepository(db));
  const subscriptions = new SubscriptionsService(
    new SubscriptionsRepository(db),
  );
  const editions = new EditionsService(new EditionsRepository(db));
  const { notes, issues, headings, recommendations } = ownedServices(db);
  const readingService = new ReadingService(new ReadingRepository(db));
  const usage = new UsageService(new UsageRepository(db));
  const answerCache = new AnswersRepository(db);
  const promptUsage: PromptUsage = {
    remaining: async (userId) =>
      Math.max(
        0,
        DAILY_LIMITS.classifier -
          (await usage.usageSince(
            userId,
            'classifier',
            usage.day(new Date()).since,
          )),
      ),
    record: async (userId) => usage.recordUsage(userId, 'classifier'),
  };
  const prompts = new PromptsService({
    ai: () => {
      if (!env.AI) {
        throw new Error('Workers AI is not bound.');
      }
      return env.AI;
    },
    usage: promptUsage,
    feeds: models.feeds,
    scores: filters,
  });
  const identity = new IdentityService(new IdentityRepository(db));
  const tokens = new TokensService(new TokensRepository(db));
  const rules = new RulesService();
  const push = new PushService(new PushRepository(db));
  const webhooks = new WebhooksService(new WebhooksRepository(db));
  const sources = new SourcesService(new SourcesRepository(db));
  const clusterArticles = new ClusterArticles(
    clustering,
    embeddings,
    models.feeds,
    articles,
  );
  const workflows = workflowServices({
    models,
    filters,
    articles,
    subscriptions,
    preferences,
    editions,
    notes,
    issues,
    headings,
    reading: readingService,
    sections,
    briefing,
    composer,
    schedules,
    rivers,
    prompts,
  });
  const delivery = deliveryServices({
    models,
    headings,
    assistant,
    reading: readingService,
    tokens,
    filters,
    subscriptions,
    notifications,
    identity,
    push,
    webhooks,
    prompts,
    rules,
    promptUsage,
    usage,
  });
  const lifecycle = lifecycleServices({
    models,
    db,
    scrape,
    subscriptions,
    preferences,
    editions,
    notes,
    headings,
    schedules,
    sources,
    notifications,
    identity,
    clusterArticles,
    notifyNewStories: delivery.notifyNewStories,
    publishIssue: workflows.publishIssue,
    publishEditionIssue: workflows.publishEditionIssue,
    sendIssueReady: delivery.sendIssueReady,
    sendBriefingReady: delivery.sendBriefingReady,
    writeScheduledBriefing: workflows.writeScheduledBriefing,
  });
  return {
    identity,
    preferences,
    sources,
    tokens,
    subscriptions,
    articles,
    reading: readingService,
    filters,
    editions,
    notes,
    issues,
    headings,
    recommendations,
    assistant,
    notifications,
    topics: new TopicsService(),
    discover: new DiscoverService(),
    podcasts: new PodcastsService(),
    brand: new BrandService(),
    rules,
    player: new PlayerService(new PlayerRepository(db)),
    shares: new SharesService(new SharesRepository(db), {
      stories: new SharedStoriesReadModel(db),
    }),
    websub: new WebsubService(sources, {
      siteUrl: SITE_URL,
      fetcher: async (url, init) => fetch(url, init),
    }),
    usage,
    answerCache,
    classifier,
    clustering,
    embeddings,
    prompts,
    push,
    webhooks,
    noteActivity: new NoteActivity(notifications),
    clusterArticles,
    countFeedVerdicts: new CountFeedVerdicts(
      models.reading,
      filters,
      classifier,
    ),
    sections,
    briefing,
    composer,
    schedules,
    rivers,
    ...workflows,
    ...delivery,
    ...lifecycle,
    models,
  };
}
