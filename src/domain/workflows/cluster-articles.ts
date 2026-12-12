/**
 * @packageDocumentation
 *
 * Clustering one edition, as a workflow. The edition is grouped with the days
 * before it, so a story finds the copies published the day before: the articles
 * that Vectorize does not hold yet are embedded, the window is grouped and its
 * clusters are stored, and clusters older than the time they are kept are
 * forgotten. It reads the articles through the read model and writes clusters
 * through the articles module, so it changes state in two modules and holds no
 * rules of its own; the figures it uses are the clustering module's.
 */

import { CLUSTER_TTL_DAYS, LOOKBACK_DAYS } from '@/domain/modules/clustering';
import { logInfo } from '@/utils/log';
import type { ArticlesService } from '@/domain/modules/articles';
import type { ClusteringService } from '@/domain/modules/clustering';
import type { EmbeddingsService } from '@/domain/modules/embeddings';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';

/** Groups one edition's stories with the days before it, and stores the clusters. */
export class ClusterArticles {
  /**
   * @param clustering - the clustering service, which groups the stories
   * @param embeddings - the embeddings service, which makes and reads the vectors
   * @param feeds - the feeds read model, which lists the articles of a window
   * @param articles - the articles service, which stores the clusters
   */
  constructor(
    readonly clustering: ClusteringService,
    readonly embeddings: EmbeddingsService,
    readonly feeds: FeedsReadModel,
    readonly articles: ArticlesService,
  ) {}

  /**
   * Cluster one edition with the days before it. Clustering is off until the
   * Vectorize binding is added: with none, nothing is embedded or compared and
   * the run reports zero.
   *
   * @param edition - the edition, as YYYY-MM-DD
   * @param env - the Worker's bindings, for Workers AI and Vectorize
   * @returns how many articles were compared and how many clusters were found
   */
  async run(
    edition: string,
    env: CloudflareEnv,
  ): Promise<{ articles: number; clusters: number }> {
    const index = env.VECTORIZE;
    if (!index) {
      logInfo({ event: 'cluster.skipped', edition, reason: 'no index' });
      return { articles: 0, clusters: 0 };
    }
    const from = this.clustering.daysBefore(edition, LOOKBACK_DAYS - 1);
    const articles = await this.feeds.windowArticles(from, edition);
    const { vectors, embedded } = await this.embeddings.vectorsFor(
      env.AI,
      index,
      articles,
      edition,
    );
    const groups = this.clustering.clusterGroups(
      articles.map((a) => {
        const vector = vectors.get(a.id);
        return { ...a, ...(vector ? { vector } : {}) };
      }),
    );
    await this.articles.writeWindowClusters(from, edition, groups);
    const expired = await this.articles.expireClusters(
      this.clustering.daysBefore(edition, CLUSTER_TTL_DAYS),
    );
    logInfo({
      event: 'cluster.completed',
      edition,
      expired,
      articles: articles.length,
      embedded,
      clusters: groups.length,
    });
    return { articles: articles.length, clusters: groups.length };
  }
}
