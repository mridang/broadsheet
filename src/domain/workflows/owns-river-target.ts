/**
 * @packageDocumentation
 *
 * Whether a river target names something of the person's: their feed, section,
 * saved search or custom edition. `all` and `saves` always do. A river may only
 * list what its owner has, so a river that names someone else's feed lists
 * nothing. It reads the person's feeds, sections, searches and editions.
 */

import type { EditionsService } from '@/domain/modules/editions';
import type { HeadingsService } from '@/domain/modules/headings';
import type { FiltersService } from '@/domain/modules/filters';
import type { RiverTarget } from '@/domain/modules/rivers';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';

/** Checks that a river names something the person owns. */
export class OwnsRiverTarget {
  /**
   * @param feeds - the feeds read model, which finds the person's feeds
   * @param subscriptions - the subscriptions service, which finds their sections
   * @param filters - the filters service, which finds their saved searches
   * @param editions - the editions service, which finds their custom editions
   */
  constructor(
    readonly feeds: FeedsReadModel,
    readonly subscriptions: SubscriptionsService,
    readonly filters: FiltersService,
    readonly editions: EditionsService,
    readonly headings: HeadingsService,
  ) {}

  /**
   * Whether a river target names something of the person's.
   *
   * @param userId - the person who pins the river
   * @param target - what the river names, once read
   * @returns true when the person owns it, or the target is `all` or `saves`
   */
  async run(userId: number, target: RiverTarget): Promise<boolean> {
    switch (target.kind) {
      case 'all':
      case 'saves': {
        return true;
      }
      case 'feed': {
        return !!(await this.feeds.getFeed(userId, target.id));
      }
      case 'section': {
        return !!(await this.headings.getSection(userId, target.id));
      }
      case 'search': {
        return !!(await this.filters.getSearch(userId, target.id));
      }
      case 'edition': {
        return !!(await this.editions.getCustomEdition(userId, target.id));
      }
      default: {
        return false;
      }
    }
  }
}
