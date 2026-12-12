/**
 * @packageDocumentation
 *
 * The newest stories a river lists for a person, at most a limit; none when what
 * it names is gone, is not theirs, or is not a river id at all. A feed, a section
 * and a search read the feeds' stories; saves read the reading table; a custom
 * edition prints the stories of its latest issue, laid out live.
 */

import { storyIds } from '@/domain/render/layout';
import type { ArticlesService } from '@/domain/modules/articles';
import type { EditionsService } from '@/domain/modules/editions';
import type { FiltersService } from '@/domain/modules/filters';
import type { RiversService } from '@/domain/modules/rivers';
import type { ArticleSummary } from '@/domain/shared/shapes';
import type { EditionIssueFor } from '@/domain/workflows/edition-issue-for';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { ReadingReadModel } from '@/domain/workflows/read-models/reading';
import type { OwnsRiverTarget } from '@/domain/workflows/owns-river-target';

/** Lists the stories a river shows. */
export class ListRiverStories {
  /**
   * @param rivers - the rivers service, which reads a river id
   * @param owns - the owns-river-target workflow, which checks the river is theirs
   * @param feeds - the feeds read model, which searches a reader's stories
   * @param reading - the reading read model, which lists saves
   * @param filters - the filters service, which finds a saved search
   * @param editions - the editions service, which finds a custom edition
   * @param articles - the articles service, which looks up an edition's stories
   * @param editionIssueFor - the edition-issue-for workflow, which lays an edition's day out
   */
  constructor(
    readonly rivers: RiversService,
    readonly owns: OwnsRiverTarget,
    readonly feeds: FeedsReadModel,
    readonly reading: ReadingReadModel,
    readonly filters: FiltersService,
    readonly editions: EditionsService,
    readonly articles: ArticlesService,
    readonly editionIssueFor: EditionIssueFor,
  ) {}

  /**
   * The newest stories a river lists for the person.
   *
   * @param userId - the person the river is pinned by
   * @param riverId - the river's id, such as `all` or `feed:3`
   * @param limit - the most stories to return
   * @returns the stories, newest first; empty when the river names nothing of theirs
   */
  async run(
    userId: number,
    riverId: string,
    limit: number,
  ): Promise<ArticleSummary[]> {
    const target = this.rivers.parseRiverId(riverId);
    if (!target || !(await this.owns.run(userId, target))) {
      return [];
    }
    switch (target.kind) {
      case 'all': {
        const found = await this.feeds.searchArticles(userId, { limit });
        return found.slice(0, limit);
      }
      case 'saves': {
        const saves = await this.reading.listSaves(userId);
        return saves.slice(0, limit).map((s) => s.article);
      }
      case 'feed': {
        const found = await this.feeds.searchArticles(userId, {
          feed: target.id,
          limit,
        });
        return found.slice(0, limit);
      }
      case 'section': {
        const allFeeds = await this.feeds.listFeeds(userId);
        const feeds = allFeeds.filter((f) => f.section_id === target.id);
        const lists = await Promise.all(
          feeds.map(async (f) =>
            this.feeds.searchArticles(userId, { feed: f.id, limit }),
          ),
        );
        return lists
          .flat()
          .toSorted((a, b) => b.id - a.id)
          .slice(0, limit);
      }
      case 'search': {
        const search = await this.filters.getSearch(userId, target.id);
        const found = await this.feeds.searchArticles(userId, {
          q: search!.query,
          ...(search!.feed_id === null ? {} : { feed: search!.feed_id }),
          limit,
        });
        return found.slice(0, limit);
      }
      case 'edition': {
        const edition = await this.editions.getCustomEdition(userId, target.id);
        const [latest] = await this.feeds.listEditions(userId);
        if (!edition || !latest) {
          return [];
        }
        const issue = await this.editionIssueFor.run(edition, latest);
        return this.articles.articlesByIds(
          storyIds(issue.layout).slice(0, limit),
        );
      }
      default: {
        return [];
      }
    }
  }
}
