/**
 * @packageDocumentation
 *
 * A custom edition's paper for one day: the stored issue when there is one, else
 * the day laid out live by the edition's own rules, with no editor's note.
 */

import type { CustomEdition } from '@/domain/modules/editions';
import type { ComposeLayout } from '@/domain/workflows/compose-layout';
import type { EditionPick } from '@/domain/workflows/edition-pick';
import type { Issue } from '@/domain/workflows/stored-issue';
import type { StoredEditionIssue } from '@/domain/workflows/stored-edition-issue';

/** The paper a custom edition prints for a day. */
export class EditionIssueFor {
  /**
   * @param storedEditionIssue - the stored-edition-issue workflow, which reads the kept issue
   * @param composeLayout - the compose-layout workflow, which lays a day out live
   * @param editionPick - the edition-pick workflow, which reads the edition's rules
   */
  constructor(
    readonly storedEditionIssue: StoredEditionIssue,
    readonly composeLayout: ComposeLayout,
    readonly editionPick: EditionPick,
  ) {}

  /**
   * A custom edition's paper for `date`: the stored issue when there is one,
   * else the day laid out live by its rules (with no editor's note).
   *
   * @param edition - the custom edition
   * @param date - the day, YYYY-MM-DD
   * @returns the paper for the day
   */
  async run(edition: CustomEdition, date: string): Promise<Issue> {
    return (
      (await this.storedEditionIssue.run(edition.id, date)) ?? {
        date,
        layout: await this.composeLayout.run(
          edition.user_id,
          date,
          edition.user_id,
          await this.editionPick.run(edition, date),
        ),
        briefing: null,
        briefing_stories: [],
        created_at: null,
      }
    );
  }
}
