/**
 * @packageDocumentation
 *
 * The app's Drizzle client, bound to its own schema. The generic client
 * builder lives in `lib/cloudflare/database`; here the app supplies its schema, so the
 * platform layer never imports the app's tables. Request-scoped code calls
 * {@link getDatabase}; code handed a raw binding (the cron handler, tests)
 * calls {@link createDatabase}.
 */

import { databases, runtime } from '@/lib/cloudflare';
import {
  users,
  sources,
  sections,
  subscriptions,
  subscriptionSections,
  articles,
  classifiers,
  saves,
  reads,
  clusters,
  issues,
  editions,
  editionIssues,
  conversations,
  messages,
  answers,
  aiUsage,
  oauthClients,
  oauthGrants,
  oauthCodes,
  oauthTokens,
  pushSubscriptions,
  webhooks,
  feedTokens,
  feedNotifications,
  notificationDeliveries,
  storyEmails,
  savedSearches,
  fetchHistory,
  notificationRules,
  userActivity,
  preferences,
  shares,
  players,
  rivers,
  briefings,
  promptScores,
  feedRecommendations,
  feedImports,
} from '@/domain/db/schema';
import type { Database as GenericDatabase } from '@/lib/cloudflare';

const schema = {
  users,
  sources,
  sections,
  subscriptions,
  subscriptionSections,
  articles,
  classifiers,
  saves,
  reads,
  clusters,
  issues,
  editions,
  editionIssues,
  conversations,
  messages,
  answers,
  aiUsage,
  oauthClients,
  oauthGrants,
  oauthCodes,
  oauthTokens,
  pushSubscriptions,
  webhooks,
  feedTokens,
  feedNotifications,
  notificationDeliveries,
  storyEmails,
  savedSearches,
  fetchHistory,
  notificationRules,
  userActivity,
  preferences,
  shares,
  players,
  rivers,
  briefings,
  promptScores,
  feedRecommendations,
  feedImports,
};

/** A Drizzle client typed against this app's schema. */
export type Database = GenericDatabase<typeof schema>;

/** Build the app's typed client from a raw D1 binding. */
export function createDatabase(d1: D1Database): Database {
  return databases.create(d1, schema);
}

/** The app's typed client bound to the current request's D1 binding. */
export function getDatabase(): Database {
  return createDatabase(runtime.db());
}
