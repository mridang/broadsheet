/**
 * @packageDocumentation
 *
 * A person's paper for one day: the stored issue when there is one, else the day
 * laid out live with no editor's note. Reading the paper never writes an issue;
 * only the daily run does.
 */

import type { ComposeLayout } from '@/domain/workflows/compose-layout';
import type { Issue, StoredIssue } from '@/domain/workflows/stored-issue';

/** The paper a person reads for a day. */
export class IssueFor {
  /**
   * @param storedIssue - the stored-issue workflow, which reads the kept issue
   * @param composeLayout - the compose-layout workflow, which lays a day out live
   */
  constructor(
    readonly storedIssue: StoredIssue,
    readonly composeLayout: ComposeLayout,
  ) {}

  /**
   * `ownerId`'s paper for `date`: the stored issue when there is one, else the
   * day laid out live (with no editor's note).
   *
   * @param ownerId - whose paper it is
   * @param date - the day, YYYY-MM-DD
   * @param readerId - the reader the live layout is for, when someone reads it
   * @returns the paper for the day
   */
  async run(ownerId: number, date: string, readerId?: number): Promise<Issue> {
    return (
      (await this.storedIssue.run(ownerId, date)) ?? {
        date,
        layout: await this.composeLayout.run(ownerId, date, readerId),
        briefing: null,
        briefing_stories: [],
        created_at: null,
      }
    );
  }
}
