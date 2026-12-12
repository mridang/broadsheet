/**
 * @packageDocumentation
 *
 * Laying out and storing a custom edition's issue for one day, as the publish-issue
 * workflow does for the default paper, with an editor's note on its top stories.
 * The edition's own rules pick its stories; asking again replaces the day's issue.
 */

import { IssueDates } from '@/domain/modules/editions';
import type { EditionsService, CustomEdition } from '@/domain/modules/editions';
import type { PreferencesService } from '@/domain/modules/preferences';
import type { BriefingFor } from '@/domain/workflows/briefing-for';
import type { ComposeLayout } from '@/domain/workflows/compose-layout';
import type { EditionPick } from '@/domain/workflows/edition-pick';

const issueDates = new IssueDates();

/** Publishes a custom edition's daily issue. */
export class PublishEditionIssue {
  /**
   * @param composeLayout - the compose-layout workflow, which lays the day out
   * @param editionPick - the edition-pick workflow, which reads the edition's rules
   * @param preferences - the preferences service, which says how to write the note
   * @param editions - the editions service, which reads and stores issues
   * @param briefingFor - the briefing-for workflow, which writes the note
   */
  constructor(
    readonly composeLayout: ComposeLayout,
    readonly editionPick: EditionPick,
    readonly preferences: PreferencesService,
    readonly editions: EditionsService,
    readonly briefingFor: BriefingFor,
  ) {}

  /**
   * Lay out and store a custom edition's issue for `date`.
   *
   * @param edition - the custom edition
   * @param date - the day, YYYY-MM-DD
   * @returns how many stories the issue prints
   */
  async run(edition: CustomEdition, date: string): Promise<number> {
    const layout = await this.composeLayout.run(
      edition.user_id,
      date,
      edition.user_id,
      await this.editionPick.run(edition, date),
    );
    const prefs = await this.preferences.get(edition.user_id);
    const priorIssue = await this.editions.getEditionIssue(
      edition.id,
      issueDates.daysBefore(date, 1),
    );
    const { briefing, briefed, stories } = await this.briefingFor.run(
      edition.user_id,
      layout,
      date,
      prefs,
      priorIssue?.briefing_stories,
    );
    await this.editions.saveEditionIssue(
      edition.id,
      date,
      JSON.stringify(layout),
      briefing,
      briefed.length > 0 ? JSON.stringify(briefed) : null,
    );
    return stories;
  }
}
