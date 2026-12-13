/**
 * @packageDocumentation
 *
 * What callers ask of the issues module: the papers stored for a person's day. Each method is one thing a caller wants done, answered by the module's repository, so a caller never touches the table.
 */

import type { IssuesRepository } from '@/domain/modules/issues/repository';

/** The one way into the issues module's data. It adds no rules of its own yet. */
export class IssuesService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: IssuesRepository) {}

  /** Store (or replace) a person's paper for one day. */
  async saveIssue(
    ...args: Parameters<IssuesRepository['saveIssue']>
  ): ReturnType<IssuesRepository['saveIssue']> {
    return this.store.saveIssue(...args);
  }

  /** A person's stored paper for one day, if one was laid out. */
  async getIssue(
    ...args: Parameters<IssuesRepository['getIssue']>
  ): ReturnType<IssuesRepository['getIssue']> {
    return this.store.getIssue(...args);
  }

  /**
   * A person's stored issues, newest first: at most `limit`, each before the
   * date `before` when given.
   */
  async listIssues(
    ...args: Parameters<IssuesRepository['listIssues']>
  ): ReturnType<IssuesRepository['listIssues']> {
    return this.store.listIssues(...args);
  }
}
