/**
 * @packageDocumentation
 *
 * Story clustering: finding the same story told by different sources. Titles
 * are compared first, and each article's embedding is compared second. Stories
 * from two or more sources whose titles or meanings agree join into one
 * cluster, capped at {@link MAX_CLUSTER} stories. The module reads no table and
 * embeds nothing on its own. The workflow that clusters an edition reads the
 * articles, asks this service for the groups, and writes them.
 *
 * @example
 * ```ts
 * const clustering = new ClusteringService({
 *   titles: new TitlesService(),
 *   minTitleLength: MIN_TITLE_LENGTH,
 * });
 * const groups = clustering.clusterGroups([
 *   { id: 1, source_id: 1, title: 'Powerful earthquake strikes coastal city' },
 *   { id: 2, source_id: 2, title: 'Powerful earthquake strikes coastal city!' },
 * ]);
 * // [[1, 2]]
 * ```
 */

export {
  CLUSTER_TTL_DAYS,
  COMMON_WORD,
  EMBEDDING_MODEL,
  EMBED_BATCH,
  LOOKBACK_DAYS,
  LOOKUP_BATCH,
  MAX_CLUSTER,
  SAME_STORY,
} from '@/domain/modules/clustering/model';
export type { ClusterItem } from '@/domain/modules/clustering/model';
export type {
  ClusteringPorts,
  ClusteringTitles,
} from '@/domain/modules/clustering/ports';
export { ClusteringService } from '@/domain/modules/clustering/service';
export { ClusterVectors } from '@/domain/modules/clustering/vectors';
