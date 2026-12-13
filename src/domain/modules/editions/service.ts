/**
 * @packageDocumentation
 *
 * What callers ask of the editions module: stored issues, briefings and custom editions. Each method is one thing a
 * caller wants done, answered by the module's repository, so a caller never
 * touches the tables.
 */

import type { EditionsRepository } from '@/domain/modules/editions/repository';

/** The one way into the editions module's data. It adds no rules of its own yet. */
export class EditionsService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: EditionsRepository) {}

  /** The person's custom edition with this id, or undefined if not theirs. */
  async getCustomEdition(
    ...args: Parameters<EditionsRepository['getCustomEdition']>
  ): ReturnType<EditionsRepository['getCustomEdition']> {
    return this.store.getCustomEdition(...args);
  }
  /**
   * Remove a custom edition and the issues it printed. True when there was
   * one to remove.
   */
  async removeCustomEdition(
    ...args: Parameters<EditionsRepository['removeCustomEdition']>
  ): ReturnType<EditionsRepository['removeCustomEdition']> {
    return this.store.removeCustomEdition(...args);
  }
  /** A custom edition's stored paper for one day, if one was laid out. */
  async getEditionIssue(
    ...args: Parameters<EditionsRepository['getEditionIssue']>
  ): ReturnType<EditionsRepository['getEditionIssue']> {
    return this.store.getEditionIssue(...args);
  }
  /** Change a custom edition. Undefined when it is not the person's. */
  async updateCustomEdition(
    ...args: Parameters<EditionsRepository['updateCustomEdition']>
  ): ReturnType<EditionsRepository['updateCustomEdition']> {
    return this.store.updateCustomEdition(...args);
  }
  /** Add a custom edition. */
  async addCustomEdition(
    ...args: Parameters<EditionsRepository['addCustomEdition']>
  ): ReturnType<EditionsRepository['addCustomEdition']> {
    return this.store.addCustomEdition(...args);
  }
  /** The person's custom editions, oldest first. */
  async listCustomEditions(
    ...args: Parameters<EditionsRepository['listCustomEditions']>
  ): ReturnType<EditionsRepository['listCustomEditions']> {
    return this.store.listCustomEditions(...args);
  }
  /** Store (or replace) a custom edition's paper for one day. */
  async saveEditionIssue(
    ...args: Parameters<EditionsRepository['saveEditionIssue']>
  ): ReturnType<EditionsRepository['saveEditionIssue']> {
    return this.store.saveEditionIssue(...args);
  }
  /** Every custom edition, for the daily run to lay out. */
  async allCustomEditions(
    ...args: Parameters<EditionsRepository['allCustomEditions']>
  ): ReturnType<EditionsRepository['allCustomEditions']> {
    return this.store.allCustomEditions(...args);
  }
}
