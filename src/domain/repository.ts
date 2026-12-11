/**
 * @packageDocumentation
 *
 * The app's data access, as one handle. A temporary facade over the module
 * services and the read models, kept so callers move to `services()` one at a
 * time. It is deleted when the last caller has moved.
 */

import {
  PreferencesRepository,
  PreferencesService,
} from '@/domain/modules/preferences';
import { IdentityRepository, IdentityService } from '@/domain/modules/identity';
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
import type { Preferences } from '@/domain/modules/preferences';
import type { Database } from '@/domain/db/client';

export {
  ANY_WORD_QUERY_PATTERN,
  CONVERSATION_TITLE_PATTERN,
  DEFAULT_PREFERENCES,
  DUE_SLACK_MS,
  FETCH_HISTORY_LIMIT,
  GRAPHEMES,
  IN_CHUNK,
  MAX_BACKOFF_MINUTES,
  PASSAGE_LENGTH,
  SEARCH_SOURCES_PATTERN,
  SEARCH_TERMS_PATTERN,
  SOURCE_ORDERS,
  STOPWORDS,
  TITLE_LENGTH,
  TRENDING_ORDERS,
  anyWordQuery,
  autoMarkReadDays,
  chunks,
  citationsOf,
  collator,
  conversationTitle,
  editionOf,
  feedOf,
  filedIn,
  ftsMatch,
  ftsQuery,
  idsOf,
  notMuted,
  phrase,
  savedAnnotation,
  searchTerms,
  sectionAndDescendants,
  sectionNames,
  sectionPath,
  storyTime,
  summaryColumns,
  tagsOf,
  treeOrder,
  trimDots,
} from '@/domain/shapes';
export type {
  ArchiveStats,
  ArchiveSummary,
  Article,
  ArticleQuery,
  ArticleSummary,
  Classifier,
  ClassifierInput,
  Clusterable,
  Conversation,
  ConversationSummary,
  CustomEdition,
  DiscoveredArticle,
  DueSource,
  EditionChanges,
  Feed,
  FeedChanges,
  FeedRecommendation,
  FeedRow,
  FeedStatistics,
  FetchOutcome,
  IssueListing,
  Message,
  NewBriefing,
  Passage,
  PassageQuery,
  Preferences,
  Profile,
  RankedSource,
  ReadScope,
  ReadState,
  SavedSearch,
  SavedStory,
  SavedSummary,
  SearchTerms,
  Section,
  SectionChanges,
  SimilarSource,
  Source,
  SourceOrder,
  SourceSuggestion,
  SourceTrendingQuery,
  StoredBriefing,
  StoredEditionIssue,
  StoredIssue,
  TagCount,
  TrendingArticle,
  TrendingKind,
  TrendingOrder,
  TrendingQuery,
  TrendingSource,
  UsageKind,
  User,
} from '@/domain/shapes';

/** The app's data access over an injected Drizzle client. */
export class Repository {
  readonly #preferences: PreferencesService;
  readonly #identity: IdentityService;
  readonly #sources: SourcesService;
  readonly #subscriptions: SubscriptionsService;
  readonly #articles: ArticlesService;
  readonly #reading: ReadingService;
  readonly #filters: FiltersService;
  readonly #editions: EditionsService;
  readonly #assistant: AssistantService;
  readonly #rm_feeds: FeedsReadModel;
  readonly #rm_reading: ReadingReadModel;

  constructor(db: Database) {
    this.#preferences = new PreferencesService(new PreferencesRepository(db));
    this.#identity = new IdentityService(new IdentityRepository(db));
    this.#sources = new SourcesService(new SourcesRepository(db));
    this.#subscriptions = new SubscriptionsService(
      new SubscriptionsRepository(db),
    );
    this.#articles = new ArticlesService(new ArticlesRepository(db));
    this.#reading = new ReadingService(new ReadingRepository(db));
    this.#filters = new FiltersService(new FiltersRepository(db));
    this.#editions = new EditionsService(new EditionsRepository(db));
    this.#assistant = new AssistantService(new AssistantRepository(db));
    this.#rm_feeds = new FeedsReadModel(db);
    this.#rm_reading = new ReadingReadModel(db);
  }

  async getPreferences(userId: number): Promise<Preferences> {
    return this.#preferences.get(userId);
  }

  async updatePreferences(
    userId: number,
    changes: Partial<Preferences>,
  ): Promise<Preferences> {
    return this.#preferences.update(userId, changes);
  }

  async allPreferences(): Promise<Map<number, Preferences>> {
    return this.#preferences.all();
  }

  async upsertUser(
    ...args: Parameters<IdentityService['upsertUser']>
  ): ReturnType<IdentityService['upsertUser']> {
    return this.#identity.upsertUser(...args);
  }

  async getUser(
    ...args: Parameters<IdentityService['getUser']>
  ): ReturnType<IdentityService['getUser']> {
    return this.#identity.getUser(...args);
  }

  async getSessionEpoch(
    ...args: Parameters<IdentityService['getSessionEpoch']>
  ): ReturnType<IdentityService['getSessionEpoch']> {
    return this.#identity.getSessionEpoch(...args);
  }

  async bumpSessionEpoch(
    ...args: Parameters<IdentityService['bumpSessionEpoch']>
  ): ReturnType<IdentityService['bumpSessionEpoch']> {
    return this.#identity.bumpSessionEpoch(...args);
  }

  async listFeeds(
    ...args: Parameters<FeedsReadModel['listFeeds']>
  ): ReturnType<FeedsReadModel['listFeeds']> {
    return this.#rm_feeds.listFeeds(...args);
  }

  async getFeed(
    ...args: Parameters<FeedsReadModel['getFeed']>
  ): ReturnType<FeedsReadModel['getFeed']> {
    return this.#rm_feeds.getFeed(...args);
  }

  async addFeed(
    ...args: Parameters<FeedsReadModel['addFeed']>
  ): ReturnType<FeedsReadModel['addFeed']> {
    return this.#rm_feeds.addFeed(...args);
  }

  async getFeedByUrl(
    ...args: Parameters<FeedsReadModel['getFeedByUrl']>
  ): ReturnType<FeedsReadModel['getFeedByUrl']> {
    return this.#rm_feeds.getFeedByUrl(...args);
  }

  async updateFeed(
    ...args: Parameters<FeedsReadModel['updateFeed']>
  ): ReturnType<FeedsReadModel['updateFeed']> {
    return this.#rm_feeds.updateFeed(...args);
  }

  async removeFeed(
    ...args: Parameters<SubscriptionsService['removeFeed']>
  ): ReturnType<SubscriptionsService['removeFeed']> {
    return this.#subscriptions.removeFeed(...args);
  }

  async moveFeeds(
    ...args: Parameters<FeedsReadModel['moveFeeds']>
  ): ReturnType<FeedsReadModel['moveFeeds']> {
    return this.#rm_feeds.moveFeeds(...args);
  }

  async removeFeeds(
    ...args: Parameters<SubscriptionsService['removeFeeds']>
  ): ReturnType<SubscriptionsService['removeFeeds']> {
    return this.#subscriptions.removeFeeds(...args);
  }

  async allSources(
    ...args: Parameters<FeedsReadModel['allSources']>
  ): ReturnType<FeedsReadModel['allSources']> {
    return this.#rm_feeds.allSources(...args);
  }

  async recordDetails(
    ...args: Parameters<SourcesService['recordDetails']>
  ): ReturnType<SourcesService['recordDetails']> {
    return this.#sources.recordDetails(...args);
  }

  async recordFetch(
    ...args: Parameters<SourcesService['recordFetch']>
  ): ReturnType<SourcesService['recordFetch']> {
    return this.#sources.recordFetch(...args);
  }

  async clearFailures(
    ...args: Parameters<SourcesService['clearFailures']>
  ): ReturnType<SourcesService['clearFailures']> {
    return this.#sources.clearFailures(...args);
  }

  async sourceById(
    ...args: Parameters<SourcesService['sourceById']>
  ): ReturnType<SourcesService['sourceById']> {
    return this.#sources.sourceById(...args);
  }

  async dueSources(
    ...args: Parameters<FeedsReadModel['dueSources']>
  ): ReturnType<FeedsReadModel['dueSources']> {
    return this.#rm_feeds.dueSources(...args);
  }

  async moveSource(
    ...args: Parameters<FeedsReadModel['moveSource']>
  ): ReturnType<FeedsReadModel['moveSource']> {
    return this.#rm_feeds.moveSource(...args);
  }

  async mergeSource(
    ...args: Parameters<SubscriptionsService['mergeSource']>
  ): ReturnType<SubscriptionsService['mergeSource']> {
    return this.#subscriptions.mergeSource(...args);
  }

  async sourceActivity(
    ...args: Parameters<ReadingReadModel['sourceActivity']>
  ): ReturnType<ReadingReadModel['sourceActivity']> {
    return this.#rm_reading.sourceActivity(...args);
  }

  async listSections(
    ...args: Parameters<SubscriptionsService['listSections']>
  ): ReturnType<SubscriptionsService['listSections']> {
    return this.#subscriptions.listSections(...args);
  }

  async getSection(
    ...args: Parameters<SubscriptionsService['getSection']>
  ): ReturnType<SubscriptionsService['getSection']> {
    return this.#subscriptions.getSection(...args);
  }

  async addSection(
    ...args: Parameters<SubscriptionsService['addSection']>
  ): ReturnType<SubscriptionsService['addSection']> {
    return this.#subscriptions.addSection(...args);
  }

  async updateSection(
    ...args: Parameters<SubscriptionsService['updateSection']>
  ): ReturnType<SubscriptionsService['updateSection']> {
    return this.#subscriptions.updateSection(...args);
  }

  async canNestUnder(
    ...args: Parameters<SubscriptionsService['canNestUnder']>
  ): ReturnType<SubscriptionsService['canNestUnder']> {
    return this.#subscriptions.canNestUnder(...args);
  }

  async removeSection(
    ...args: Parameters<FeedsReadModel['removeSection']>
  ): ReturnType<FeedsReadModel['removeSection']> {
    return this.#rm_feeds.removeSection(...args);
  }

  async writeEdition(
    ...args: Parameters<ReadingReadModel['writeEdition']>
  ): ReturnType<ReadingReadModel['writeEdition']> {
    return this.#rm_reading.writeEdition(...args);
  }

  sourceArticles(
    ...args: Parameters<ArticlesService['sourceArticles']>
  ): ReturnType<ArticlesService['sourceArticles']> {
    return this.#articles.sourceArticles(...args);
  }

  async listEditions(
    ...args: Parameters<FeedsReadModel['listEditions']>
  ): ReturnType<FeedsReadModel['listEditions']> {
    return this.#rm_feeds.listEditions(...args);
  }

  async editionsForSource(
    ...args: Parameters<ArticlesService['editionsForSource']>
  ): ReturnType<ArticlesService['editionsForSource']> {
    return this.#articles.editionsForSource(...args);
  }

  async searchArticles(
    ...args: Parameters<FeedsReadModel['searchArticles']>
  ): ReturnType<FeedsReadModel['searchArticles']> {
    return this.#rm_feeds.searchArticles(...args);
  }

  async setBodyText(
    ...args: Parameters<ArticlesService['setBodyText']>
  ): ReturnType<ArticlesService['setBodyText']> {
    return this.#articles.setBodyText(...args);
  }

  async similarArticles(
    ...args: Parameters<FeedsReadModel['similarArticles']>
  ): ReturnType<FeedsReadModel['similarArticles']> {
    return this.#rm_feeds.similarArticles(...args);
  }

  async listSearches(
    ...args: Parameters<FiltersService['listSearches']>
  ): ReturnType<FiltersService['listSearches']> {
    return this.#filters.listSearches(...args);
  }

  async getSearch(
    ...args: Parameters<FiltersService['getSearch']>
  ): ReturnType<FiltersService['getSearch']> {
    return this.#filters.getSearch(...args);
  }

  async addSearch(
    ...args: Parameters<FiltersService['addSearch']>
  ): ReturnType<FiltersService['addSearch']> {
    return this.#filters.addSearch(...args);
  }

  async removeSearch(
    ...args: Parameters<FiltersService['removeSearch']>
  ): ReturnType<FiltersService['removeSearch']> {
    return this.#filters.removeSearch(...args);
  }

  async getArticle(
    ...args: Parameters<FeedsReadModel['getArticle']>
  ): ReturnType<FeedsReadModel['getArticle']> {
    return this.#rm_feeds.getArticle(...args);
  }

  async listClassifiers(
    ...args: Parameters<FiltersService['listClassifiers']>
  ): ReturnType<FiltersService['listClassifiers']> {
    return this.#filters.listClassifiers(...args);
  }

  async addClassifier(
    ...args: Parameters<FiltersService['addClassifier']>
  ): ReturnType<FiltersService['addClassifier']> {
    return this.#filters.addClassifier(...args);
  }

  async removeClassifier(
    ...args: Parameters<FiltersService['removeClassifier']>
  ): ReturnType<FiltersService['removeClassifier']> {
    return this.#filters.removeClassifier(...args);
  }

  async saveArticle(
    ...args: Parameters<ReadingReadModel['saveArticle']>
  ): ReturnType<ReadingReadModel['saveArticle']> {
    return this.#rm_reading.saveArticle(...args);
  }

  async getSave(
    ...args: Parameters<ReadingReadModel['getSave']>
  ): ReturnType<ReadingReadModel['getSave']> {
    return this.#rm_reading.getSave(...args);
  }

  async unsaveArticle(
    ...args: Parameters<ReadingService['unsaveArticle']>
  ): ReturnType<ReadingService['unsaveArticle']> {
    return this.#reading.unsaveArticle(...args);
  }

  async listSaves(
    ...args: Parameters<ReadingReadModel['listSaves']>
  ): ReturnType<ReadingReadModel['listSaves']> {
    return this.#rm_reading.listSaves(...args);
  }

  async annotateSave(
    ...args: Parameters<ReadingReadModel['annotateSave']>
  ): ReturnType<ReadingReadModel['annotateSave']> {
    return this.#rm_reading.annotateSave(...args);
  }

  async markRead(
    ...args: Parameters<ReadingReadModel['markRead']>
  ): ReturnType<ReadingReadModel['markRead']> {
    return this.#rm_reading.markRead(...args);
  }

  async markUnread(
    ...args: Parameters<ReadingService['markUnread']>
  ): ReturnType<ReadingService['markUnread']> {
    return this.#reading.markUnread(...args);
  }

  async readState(
    ...args: Parameters<ReadingReadModel['readState']>
  ): ReturnType<ReadingReadModel['readState']> {
    return this.#rm_reading.readState(...args);
  }

  async storiesPerMonth(
    ...args: Parameters<FeedsReadModel['storiesPerMonth']>
  ): ReturnType<FeedsReadModel['storiesPerMonth']> {
    return this.#rm_feeds.storiesPerMonth(...args);
  }

  async unreadCounts(
    ...args: Parameters<ReadingReadModel['unreadCounts']>
  ): ReturnType<ReadingReadModel['unreadCounts']> {
    return this.#rm_reading.unreadCounts(...args);
  }

  async unreadSourceArticles(
    ...args: Parameters<ReadingReadModel['unreadSourceArticles']>
  ): ReturnType<ReadingReadModel['unreadSourceArticles']> {
    return this.#rm_reading.unreadSourceArticles(...args);
  }

  async archiveStats(
    ...args: Parameters<ReadingReadModel['archiveStats']>
  ): ReturnType<ReadingReadModel['archiveStats']> {
    return this.#rm_reading.archiveStats(...args);
  }

  async feedStatistics(
    ...args: Parameters<FeedsReadModel['feedStatistics']>
  ): ReturnType<FeedsReadModel['feedStatistics']> {
    return this.#rm_feeds.feedStatistics(...args);
  }

  async storyCounts(
    ...args: Parameters<FeedsReadModel['storyCounts']>
  ): ReturnType<FeedsReadModel['storyCounts']> {
    return this.#rm_feeds.storyCounts(...args);
  }

  async editionArticles(
    ...args: Parameters<FeedsReadModel['editionArticles']>
  ): ReturnType<FeedsReadModel['editionArticles']> {
    return this.#rm_feeds.editionArticles(...args);
  }

  async windowArticles(
    ...args: Parameters<FeedsReadModel['windowArticles']>
  ): ReturnType<FeedsReadModel['windowArticles']> {
    return this.#rm_feeds.windowArticles(...args);
  }

  async writeClusters(
    ...args: Parameters<ArticlesService['writeClusters']>
  ): ReturnType<ArticlesService['writeClusters']> {
    return this.#articles.writeClusters(...args);
  }

  async writeWindowClusters(
    ...args: Parameters<ArticlesService['writeWindowClusters']>
  ): ReturnType<ArticlesService['writeWindowClusters']> {
    return this.#articles.writeWindowClusters(...args);
  }

  async expireClusters(
    ...args: Parameters<ArticlesService['expireClusters']>
  ): ReturnType<ArticlesService['expireClusters']> {
    return this.#articles.expireClusters(...args);
  }

  async clusterMembers(
    ...args: Parameters<FeedsReadModel['clusterMembers']>
  ): ReturnType<FeedsReadModel['clusterMembers']> {
    return this.#rm_feeds.clusterMembers(...args);
  }

  async articlesByIds(
    ...args: Parameters<ArticlesService['articlesByIds']>
  ): ReturnType<ArticlesService['articlesByIds']> {
    return this.#articles.articlesByIds(...args);
  }

  async readerIds(
    ...args: Parameters<SubscriptionsService['readerIds']>
  ): ReturnType<SubscriptionsService['readerIds']> {
    return this.#subscriptions.readerIds(...args);
  }

  async saveIssue(
    ...args: Parameters<EditionsService['saveIssue']>
  ): ReturnType<EditionsService['saveIssue']> {
    return this.#editions.saveIssue(...args);
  }

  async getIssue(
    ...args: Parameters<EditionsService['getIssue']>
  ): ReturnType<EditionsService['getIssue']> {
    return this.#editions.getIssue(...args);
  }

  async listCustomEditions(
    ...args: Parameters<EditionsService['listCustomEditions']>
  ): ReturnType<EditionsService['listCustomEditions']> {
    return this.#editions.listCustomEditions(...args);
  }

  async allCustomEditions(
    ...args: Parameters<EditionsService['allCustomEditions']>
  ): ReturnType<EditionsService['allCustomEditions']> {
    return this.#editions.allCustomEditions(...args);
  }

  async getCustomEdition(
    ...args: Parameters<EditionsService['getCustomEdition']>
  ): ReturnType<EditionsService['getCustomEdition']> {
    return this.#editions.getCustomEdition(...args);
  }

  async addCustomEdition(
    ...args: Parameters<EditionsService['addCustomEdition']>
  ): ReturnType<EditionsService['addCustomEdition']> {
    return this.#editions.addCustomEdition(...args);
  }

  async updateCustomEdition(
    ...args: Parameters<EditionsService['updateCustomEdition']>
  ): ReturnType<EditionsService['updateCustomEdition']> {
    return this.#editions.updateCustomEdition(...args);
  }

  async removeCustomEdition(
    ...args: Parameters<EditionsService['removeCustomEdition']>
  ): ReturnType<EditionsService['removeCustomEdition']> {
    return this.#editions.removeCustomEdition(...args);
  }

  async saveEditionIssue(
    ...args: Parameters<EditionsService['saveEditionIssue']>
  ): ReturnType<EditionsService['saveEditionIssue']> {
    return this.#editions.saveEditionIssue(...args);
  }

  async getEditionIssue(
    ...args: Parameters<EditionsService['getEditionIssue']>
  ): ReturnType<EditionsService['getEditionIssue']> {
    return this.#editions.getEditionIssue(...args);
  }

  async matchingArticleIds(
    ...args: Parameters<ArticlesService['matchingArticleIds']>
  ): ReturnType<ArticlesService['matchingArticleIds']> {
    return this.#articles.matchingArticleIds(...args);
  }

  async taggedArticleIds(
    ...args: Parameters<ReadingService['taggedArticleIds']>
  ): ReturnType<ReadingService['taggedArticleIds']> {
    return this.#reading.taggedArticleIds(...args);
  }

  async trendingArticles(
    ...args: Parameters<ReadingReadModel['trendingArticles']>
  ): ReturnType<ReadingReadModel['trendingArticles']> {
    return this.#rm_reading.trendingArticles(...args);
  }

  async trendingSources(
    ...args: Parameters<ReadingReadModel['trendingSources']>
  ): ReturnType<ReadingReadModel['trendingSources']> {
    return this.#rm_reading.trendingSources(...args);
  }

  async recordReadTime(
    ...args: Parameters<ReadingService['recordReadTime']>
  ): ReturnType<ReadingService['recordReadTime']> {
    return this.#reading.recordReadTime(...args);
  }

  async articleTitles(
    ...args: Parameters<ArticlesService['articleTitles']>
  ): ReturnType<ArticlesService['articleTitles']> {
    return this.#articles.articleTitles(...args);
  }

  async addConversation(
    ...args: Parameters<AssistantService['addConversation']>
  ): ReturnType<AssistantService['addConversation']> {
    return this.#assistant.addConversation(...args);
  }

  async getConversation(
    ...args: Parameters<AssistantService['getConversation']>
  ): ReturnType<AssistantService['getConversation']> {
    return this.#assistant.getConversation(...args);
  }

  async listMessages(
    ...args: Parameters<AssistantService['listMessages']>
  ): ReturnType<AssistantService['listMessages']> {
    return this.#assistant.listMessages(...args);
  }

  async addMessage(
    ...args: Parameters<AssistantService['addMessage']>
  ): ReturnType<AssistantService['addMessage']> {
    return this.#assistant.addMessage(...args);
  }

  async suggestSources(
    ...args: Parameters<FeedsReadModel['suggestSources']>
  ): ReturnType<FeedsReadModel['suggestSources']> {
    return this.#rm_feeds.suggestSources(...args);
  }

  async sourceCounts(
    ...args: Parameters<ArticlesService['sourceCounts']>
  ): ReturnType<ArticlesService['sourceCounts']> {
    return this.#articles.sourceCounts(...args);
  }

  async readSourceIds(
    ...args: Parameters<ReadingReadModel['readSourceIds']>
  ): ReturnType<ReadingReadModel['readSourceIds']> {
    return this.#rm_reading.readSourceIds(...args);
  }

  async briefingArticles(
    ...args: Parameters<FeedsReadModel['briefingArticles']>
  ): ReturnType<FeedsReadModel['briefingArticles']> {
    return this.#rm_feeds.briefingArticles(...args);
  }

  async searchSince(
    ...args: Parameters<FeedsReadModel['searchSince']>
  ): ReturnType<FeedsReadModel['searchSince']> {
    return this.#rm_feeds.searchSince(...args);
  }

  async popularArticles(
    ...args: Parameters<ReadingReadModel['popularArticles']>
  ): ReturnType<ReadingReadModel['popularArticles']> {
    return this.#rm_reading.popularArticles(...args);
  }

  async saveBriefing(
    ...args: Parameters<EditionsService['saveBriefing']>
  ): ReturnType<EditionsService['saveBriefing']> {
    return this.#editions.saveBriefing(...args);
  }

  async findBriefing(
    ...args: Parameters<EditionsService['findBriefing']>
  ): ReturnType<EditionsService['findBriefing']> {
    return this.#editions.findBriefing(...args);
  }

  async getBriefing(
    ...args: Parameters<EditionsService['getBriefing']>
  ): ReturnType<EditionsService['getBriefing']> {
    return this.#editions.getBriefing(...args);
  }

  async listBriefings(
    ...args: Parameters<EditionsService['listBriefings']>
  ): ReturnType<EditionsService['listBriefings']> {
    return this.#editions.listBriefings(...args);
  }

  async briefedSince(
    ...args: Parameters<EditionsService['briefedSince']>
  ): ReturnType<EditionsService['briefedSince']> {
    return this.#editions.briefedSince(...args);
  }

  async clusterSiblingIds(
    ...args: Parameters<FeedsReadModel['clusterSiblingIds']>
  ): ReturnType<FeedsReadModel['clusterSiblingIds']> {
    return this.#rm_feeds.clusterSiblingIds(...args);
  }

  async listIssues(
    ...args: Parameters<EditionsService['listIssues']>
  ): ReturnType<EditionsService['listIssues']> {
    return this.#editions.listIssues(...args);
  }

  async retrievePassages(
    ...args: Parameters<ReadingReadModel['retrievePassages']>
  ): ReturnType<ReadingReadModel['retrievePassages']> {
    return this.#rm_reading.retrievePassages(...args);
  }

  async savedPassages(
    ...args: Parameters<ReadingReadModel['savedPassages']>
  ): ReturnType<ReadingReadModel['savedPassages']> {
    return this.#rm_reading.savedPassages(...args);
  }

  async sharedArticleIds(
    ...args: Parameters<ReadingService['sharedArticleIds']>
  ): ReturnType<ReadingService['sharedArticleIds']> {
    return this.#reading.sharedArticleIds(...args);
  }

  async sharedPassages(
    ...args: Parameters<ReadingReadModel['sharedPassages']>
  ): ReturnType<ReadingReadModel['sharedPassages']> {
    return this.#rm_reading.sharedPassages(...args);
  }

  async recentReadPassages(
    ...args: Parameters<ReadingReadModel['recentReadPassages']>
  ): ReturnType<ReadingReadModel['recentReadPassages']> {
    return this.#rm_reading.recentReadPassages(...args);
  }

  async reachableArticle(
    ...args: Parameters<ReadingReadModel['reachableArticle']>
  ): ReturnType<ReadingReadModel['reachableArticle']> {
    return this.#rm_reading.reachableArticle(...args);
  }

  async savedSummary(
    ...args: Parameters<ReadingReadModel['savedSummary']>
  ): ReturnType<ReadingReadModel['savedSummary']> {
    return this.#rm_reading.savedSummary(...args);
  }

  async saveAnnotation(
    ...args: Parameters<ReadingService['saveAnnotation']>
  ): ReturnType<ReadingService['saveAnnotation']> {
    return this.#reading.saveAnnotation(...args);
  }

  async archiveSummary(
    ...args: Parameters<ReadingReadModel['archiveSummary']>
  ): ReturnType<ReadingReadModel['archiveSummary']> {
    return this.#rm_reading.archiveSummary(...args);
  }

  async cachedAnswer(
    ...args: Parameters<AssistantService['cachedAnswer']>
  ): ReturnType<AssistantService['cachedAnswer']> {
    return this.#assistant.cachedAnswer(...args);
  }

  async storeAnswer(
    ...args: Parameters<AssistantService['storeAnswer']>
  ): ReturnType<AssistantService['storeAnswer']> {
    return this.#assistant.storeAnswer(...args);
  }

  async recordUsage(
    ...args: Parameters<AssistantService['recordUsage']>
  ): ReturnType<AssistantService['recordUsage']> {
    return this.#assistant.recordUsage(...args);
  }

  async usageSince(
    ...args: Parameters<AssistantService['usageSince']>
  ): ReturnType<AssistantService['usageSince']> {
    return this.#assistant.usageSince(...args);
  }

  async listConversations(
    ...args: Parameters<AssistantService['listConversations']>
  ): ReturnType<AssistantService['listConversations']> {
    return this.#assistant.listConversations(...args);
  }

  async touchConversation(
    ...args: Parameters<AssistantService['touchConversation']>
  ): ReturnType<AssistantService['touchConversation']> {
    return this.#assistant.touchConversation(...args);
  }

  async removeConversation(
    ...args: Parameters<AssistantService['removeConversation']>
  ): ReturnType<AssistantService['removeConversation']> {
    return this.#assistant.removeConversation(...args);
  }

  async similarSources(
    ...args: Parameters<FeedsReadModel['similarSources']>
  ): ReturnType<FeedsReadModel['similarSources']> {
    return this.#rm_feeds.similarSources(...args);
  }

  async discoverArticles(
    ...args: Parameters<ReadingReadModel['discoverArticles']>
  ): ReturnType<ReadingReadModel['discoverArticles']> {
    return this.#rm_reading.discoverArticles(...args);
  }

  async savedTagCounts(
    ...args: Parameters<ReadingService['savedTagCounts']>
  ): ReturnType<ReadingService['savedTagCounts']> {
    return this.#reading.savedTagCounts(...args);
  }

  async savedSourceCounts(
    ...args: Parameters<ReadingReadModel['savedSourceCounts']>
  ): ReturnType<ReadingReadModel['savedSourceCounts']> {
    return this.#rm_reading.savedSourceCounts(...args);
  }

  async retagSaves(
    ...args: Parameters<ReadingService['retagSaves']>
  ): ReturnType<ReadingService['retagSaves']> {
    return this.#reading.retagSaves(...args);
  }

  async markAllRead(
    ...args: Parameters<ReadingReadModel['markAllRead']>
  ): ReturnType<ReadingReadModel['markAllRead']> {
    return this.#rm_reading.markAllRead(...args);
  }

  async unscoredPrompts(
    ...args: Parameters<FeedsReadModel['unscoredPrompts']>
  ): ReturnType<FeedsReadModel['unscoredPrompts']> {
    return this.#rm_feeds.unscoredPrompts(...args);
  }

  async savePromptScores(
    ...args: Parameters<FiltersService['savePromptScores']>
  ): ReturnType<FiltersService['savePromptScores']> {
    return this.#filters.savePromptScores(...args);
  }

  async promptMatches(
    ...args: Parameters<FiltersService['promptMatches']>
  ): ReturnType<FiltersService['promptMatches']> {
    return this.#filters.promptMatches(...args);
  }

  async trendingSites(
    ...args: Parameters<ReadingReadModel['trendingSites']>
  ): ReturnType<ReadingReadModel['trendingSites']> {
    return this.#rm_reading.trendingSites(...args);
  }

  async searchSources(
    ...args: Parameters<FeedsReadModel['searchSources']>
  ): ReturnType<FeedsReadModel['searchSources']> {
    return this.#rm_feeds.searchSources(...args);
  }

  async addRecommendation(
    ...args: Parameters<SubscriptionsService['addRecommendation']>
  ): ReturnType<SubscriptionsService['addRecommendation']> {
    return this.#subscriptions.addRecommendation(...args);
  }

  async listRecommendations(
    ...args: Parameters<SubscriptionsService['listRecommendations']>
  ): ReturnType<SubscriptionsService['listRecommendations']> {
    return this.#subscriptions.listRecommendations(...args);
  }

  async decideRecommendation(
    ...args: Parameters<SubscriptionsService['decideRecommendation']>
  ): ReturnType<SubscriptionsService['decideRecommendation']> {
    return this.#subscriptions.decideRecommendation(...args);
  }
}
