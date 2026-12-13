/**
 * @packageDocumentation
 *
 * Recommendations: feeds put forward for everyone, each waiting for a curator to
 * approve or decline it. The module owns the `feed_recommendations` table and the
 * status each recommendation moves through. Following an approved feed is the work
 * of the subscriptions module.
 *
 * @example
 * ```ts
 * const recommendations = new RecommendationsService(
 *   new RecommendationsRepository(db),
 * );
 * const pending = await recommendations.listRecommendations('pending');
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own table, and it
 * calls no other module, so `ports.ts` declares no interface.
 */

export { RecommendationsRepository } from '@/domain/modules/recommendations/repository';
export { RecommendationsService } from '@/domain/modules/recommendations/service';
export type { RecommendationsPorts } from '@/domain/modules/recommendations/ports';
export type { FeedRecommendation } from '@/domain/modules/recommendations/model';
