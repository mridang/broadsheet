/**
 * @packageDocumentation
 *
 * Everything a person's rivers can list, each with the name it shows under: `all`
 * and `saves`, then one for each of their feeds, sections, saved searches and
 * custom editions. It reads those four and changes nothing.
 */

import type { EditionsService } from '@/domain/modules/editions';
import type { HeadingsService } from '@/domain/modules/headings';
import type { FiltersService } from '@/domain/modules/filters';
import type { RiverChoice } from '@/domain/modules/rivers';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';

/** Names what a person's rivers can list. */
export class ListRiverChoices {
  /**
   * @param feeds - the feeds read model, which lists the person's feeds
   * @param subscriptions - the subscriptions service, which lists their sections
   * @param filters - the filters service, which lists their saved searches
   * @param editions - the editions service, which lists their custom editions
   */
  constructor(
    readonly feeds: FeedsReadModel,
    readonly subscriptions: SubscriptionsService,
    readonly filters: FiltersService,
    readonly editions: EditionsService,
    readonly headings: HeadingsService,
  ) {}

  /**
   * Everything of the person's a river can list, named.
   *
   * @param userId - the person whose rivers are offered
   * @returns each choice, with the label it shows under
   */
  async run(userId: number): Promise<RiverChoice[]> {
    const [feeds, sections, searches, editions] = await Promise.all([
      this.feeds.listFeeds(userId),
      this.headings.listSections(userId),
      this.filters.listSearches(userId),
      this.editions.listCustomEditions(userId),
    ]);
    return [
      { river_id: 'all', label: 'All stories' },
      { river_id: 'saves', label: 'Saved stories' },
      ...feeds.map((f) => ({
        river_id: `feed:${f.id}`,
        label: f.title || f.url,
      })),
      ...sections.map((s) => ({ river_id: `section:${s.id}`, label: s.name })),
      ...searches.map((s) => ({
        river_id: `search:${s.id}`,
        label: `Search: ${s.query}`,
      })),
      ...editions.map((event) => ({
        river_id: `edition:${event.id}`,
        label: event.name,
      })),
    ];
  }
}
