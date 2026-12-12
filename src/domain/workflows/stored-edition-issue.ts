/**
 * @packageDocumentation
 *
 * A custom edition's stored issue for one day, kept by its daily run the way a
 * person's default issue is kept. A stored issue whose layout no longer reads is
 * treated as not stored.
 */

import { parseLayout } from '@/domain/render/layout';
import type { EditionsService } from '@/domain/modules/editions';
import type { SectionsService } from '@/domain/modules/sections';
import type { Issue } from '@/domain/workflows/stored-issue';

/** Reads a custom edition's stored issues. */
export class StoredEditionIssue {
  /**
   * @param editions - the editions service, which reads the stored issue row
   * @param sections - the sections service, which reads the stored story list
   */
  constructor(
    readonly editions: EditionsService,
    readonly sections: SectionsService,
  ) {}

  /**
   * A custom edition's stored issue for `date`, if one was laid out and still reads.
   *
   * @param editionId - the custom edition
   * @param date - the day, YYYY-MM-DD
   * @returns the issue, or undefined when none was stored
   */
  async run(editionId: number, date: string): Promise<Issue | undefined> {
    const row = await this.editions.getEditionIssue(editionId, date);
    const layout = row ? parseLayout(row.layout) : undefined;
    return row && layout
      ? {
          date,
          layout,
          briefing: row.briefing,
          briefing_stories: this.sections.parseStories(row.briefing_stories),
          created_at: row.created_at,
        }
      : undefined;
  }
}
