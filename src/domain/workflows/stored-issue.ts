/**
 * @packageDocumentation
 *
 * A person's stored issue for one day: the layout laid out and kept by the daily
 * run, with its note and the stories the note covered. A stored issue whose
 * layout no longer reads is treated as not stored. The shape of an issue is
 * {@link Issue}, which the app's pages and the API both return.
 */

import { parseLayout } from '@/domain/render/layout';
import type { EditionsService } from '@/domain/modules/editions';
import type { BriefedStory, SectionsService } from '@/domain/modules/sections';
import type { Layout } from '@/domain/render/layout';

/** One day's paper: its layout and, when one was written, the note. */
export interface Issue {
  readonly date: string;
  readonly layout: Layout;
  readonly briefing: string | null;
  /** The stories the note covers and why each was picked. */
  readonly briefing_stories: readonly BriefedStory[];
  /** When it was stored; null for a paper laid out live. */
  readonly created_at: string | null;
}

/** Reads a person's stored issues. */
export class StoredIssue {
  /**
   * @param editions - the editions service, which reads the stored issue row
   * @param sections - the sections service, which reads the stored story list
   */
  constructor(
    readonly editions: EditionsService,
    readonly sections: SectionsService,
  ) {}

  /**
   * A person's stored issue for `date`, if one was laid out and still reads.
   *
   * @param userId - whose issue is read
   * @param date - the day, YYYY-MM-DD
   * @returns the issue, or undefined when none was stored
   */
  async run(userId: number, date: string): Promise<Issue | undefined> {
    const row = await this.editions.getIssue(userId, date);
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
