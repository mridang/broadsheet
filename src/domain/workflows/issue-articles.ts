/**
 * @packageDocumentation
 *
 * The articles a layout prints, looked up by id, so a caller can read the
 * headline and source of each story the paper shows. It reads the articles
 * table through the articles service and changes nothing.
 */

import { storyIds } from '@/domain/render/layout';
import type { ArticlesService } from '@/domain/modules/articles';
import type { Layout } from '@/domain/render/layout';
import type { Article } from '@/domain/shared/shapes';

/** Looks up the articles a layout prints. */
export class IssueArticles {
  /** @param articles - the articles service, which reads the stories by id */
  constructor(readonly articles: ArticlesService) {}

  /**
   * The articles a layout prints, by id.
   *
   * @param layout - the layout whose stories are looked up
   * @returns each story the layout prints, keyed by its id
   */
  async run(layout: Layout): Promise<Map<number, Article>> {
    const rows = await this.articles.articlesByIds(storyIds(layout));
    return new Map(rows.map((a) => [a.id, a]));
  }
}
