/**
 * @packageDocumentation
 *
 * The person's pinned rivers, each filled with its newest stories and its name,
 * and the choices for pinning another: what the front page shows. A river whose
 * name is no longer among the choices is left off the page.
 */

import type {
  River,
  RiverChoice,
  RiversService,
} from '@/domain/modules/rivers';
import type { ArticleSummary } from '@/domain/modules/articles';
import type { ListRiverChoices } from '@/domain/workflows/list-river-choices';
import type { ListRiverStories } from '@/domain/workflows/list-river-stories';

/** How many stories a river shows on the front page. */
const RIVER_STORIES = 5;

/** Fills the person's pinned rivers for the front page. */
export class FrontPageRivers {
  /**
   * @param rivers - the rivers service, which lists the pinned rivers
   * @param choices - the list-river-choices workflow, which names what can be pinned
   * @param stories - the list-river-stories workflow, which fills each river
   */
  constructor(
    readonly rivers: RiversService,
    readonly choices: ListRiverChoices,
    readonly stories: ListRiverStories,
  ) {}

  /**
   * The person's rivers filled with their newest stories and names, and the
   * choices for pinning another.
   *
   * @param userId - the person whose front page this is
   * @returns the rivers with their labels and stories, and the choices offered
   */
  async run(userId: number): Promise<{
    readonly rivers: {
      readonly river: River;
      readonly label: string;
      readonly stories: ArticleSummary[];
    }[];
    readonly options: RiverChoice[];
  }> {
    const [pinned, options] = await Promise.all([
      this.rivers.list(userId),
      this.choices.run(userId),
    ]);
    const labels = new Map(options.map((o) => [o.river_id, o.label]));
    const pinnedRivers = await Promise.all(
      pinned
        .filter((river) => labels.has(river.river_id))
        .map(async (river) => ({
          river,
          label: labels.get(river.river_id)!,
          stories: await this.stories.run(
            userId,
            river.river_id,
            RIVER_STORIES,
          ),
        })),
    );
    return { rivers: pinnedRivers, options };
  }
}
