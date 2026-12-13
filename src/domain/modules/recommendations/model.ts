/**
 * @packageDocumentation
 *
 * A feed recommendation is a feed put forward for everyone, waiting for a curator
 * to approve or decline it. The module owns the `feed_recommendations` table; the
 * row shape lives here and callers import it from the barrel.
 */

import type { feedRecommendations } from '@/domain/db/schema';

/** A feed put forward for everyone. */
export type FeedRecommendation = typeof feedRecommendations.$inferSelect;
