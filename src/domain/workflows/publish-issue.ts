/**
 * @packageDocumentation
 *
 * Laying out and storing a person's issue for one day, with an editor's note on
 * its top stories. It scores the reader's AI prompts first, so the paper the
 * reader sees is judged against their own prompts, then writes the day's issue
 * over any earlier one, so asking again replaces it.
 */

import { IssueDates } from '@/domain/modules/editions';
import type { EditionsService } from '@/domain/modules/editions';
import type { PreferencesService } from '@/domain/modules/preferences';
import type { PromptsService } from '@/domain/modules/prompts';
import type { ComposeLayout } from '@/domain/workflows/compose-layout';
import type { BriefingFor } from '@/domain/workflows/briefing-for';

const issueDates = new IssueDates();

/** Publishes a person's default daily issue. */
export class PublishIssue {
  /**
   * @param prompts - the prompts service, which scores the reader's AI prompts
   * @param composeLayout - the compose-layout workflow, which lays the day out
   * @param preferences - the preferences service, which says how to write the note
   * @param editions - the editions service, which reads and stores issues
   * @param briefingFor - the briefing-for workflow, which writes the note
   */
  constructor(
    readonly prompts: PromptsService,
    readonly composeLayout: ComposeLayout,
    readonly preferences: PreferencesService,
    readonly editions: EditionsService,
    readonly briefingFor: BriefingFor,
  ) {}

  /**
   * Lay out and store a person's issue for `date`, with an editor's note on its
   * top stories.
   *
   * @param userId - the person whose issue this is
   * @param date - the day, YYYY-MM-DD
   * @returns how many stories the issue prints
   */
  async run(userId: number, date: string): Promise<number> {
    await this.prompts.scorePrompts(userId, date);
    const layout = await this.composeLayout.run(userId, date, userId);
    const prefs = await this.preferences.get(userId);
    const priorIssue = await this.editions.getIssue(
      userId,
      issueDates.daysBefore(date, 1),
    );
    const { briefing, briefed, stories } = await this.briefingFor.run(
      userId,
      layout,
      date,
      prefs,
      priorIssue?.briefing_stories,
    );
    await this.editions.saveIssue(
      userId,
      date,
      JSON.stringify(layout),
      briefing,
      briefed.length > 0 ? JSON.stringify(briefed) : null,
    );
    return stories;
  }
}
