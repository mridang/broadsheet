/**
 * @packageDocumentation
 *
 * What a custom edition's rules pick on a day: its sections, and the stories that
 * match its search and are saved under its tag. A rule that is not set picks
 * nothing, and with neither a search nor a tag every story of its sections prints.
 * It reads the articles and reading tables and changes nothing.
 */

import type { ArticlesService } from '@/domain/modules/articles';
import type { ReadingService } from '@/domain/modules/reading';
import type { CustomEdition } from '@/domain/modules/editions';
import type { IssuePick } from '@/domain/workflows/compose-layout';

/** Works out what a custom edition prints on a day. */
export class EditionPick {
  /**
   * @param articles - the articles service, which matches stories to a search
   * @param reading - the reading service, which finds stories saved under a tag
   */
  constructor(
    readonly articles: ArticlesService,
    readonly reading: ReadingService,
  ) {}

  /**
   * What a custom edition's rules pick on `date`.
   *
   * @param edition - the custom edition
   * @param date - the day, YYYY-MM-DD
   * @returns the sections to print and, when it has a search or tag, what to keep
   */
  async run(edition: CustomEdition, date: string): Promise<IssuePick> {
    const sets = await Promise.all([
      edition.query
        ? this.articles.matchingArticleIds(date, edition.query)
        : undefined,
      edition.tag
        ? this.reading.taggedArticleIds(edition.user_id, edition.tag)
        : undefined,
    ]);
    const filters = sets.filter((set): set is Set<number> => set !== undefined);
    return {
      sectionIds: edition.section_ids,
      ...(filters.length > 0
        ? { keep: (id: number) => filters.every((set) => set.has(id)) }
        : {}),
    };
  }
}
