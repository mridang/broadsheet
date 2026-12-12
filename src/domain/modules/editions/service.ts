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

  /**
   * The stories the person's briefings since `since` covered, leaving out
   * the one for `except` (a slot and local date) that is being written again.
   */
  async briefedSince(
    ...args: Parameters<EditionsRepository['briefedSince']>
  ): ReturnType<EditionsRepository['briefedSince']> {
    return this.store.briefedSince(...args);
  }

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

  /** A person's stored paper for one day, if one was laid out. */
  async getIssue(
    ...args: Parameters<EditionsRepository['getIssue']>
  ): ReturnType<EditionsRepository['getIssue']> {
    return this.store.getIssue(...args);
  }

  /** A person's briefing for a slot and day, if one was written. */
  async findBriefing(
    ...args: Parameters<EditionsRepository['findBriefing']>
  ): ReturnType<EditionsRepository['findBriefing']> {
    return this.store.findBriefing(...args);
  }

  /** Change a custom edition. Undefined when it is not the person's. */
  async updateCustomEdition(
    ...args: Parameters<EditionsRepository['updateCustomEdition']>
  ): ReturnType<EditionsRepository['updateCustomEdition']> {
    return this.store.updateCustomEdition(...args);
  }

  /** Store (or replace) a person's paper for one day. */
  async saveIssue(
    ...args: Parameters<EditionsRepository['saveIssue']>
  ): ReturnType<EditionsRepository['saveIssue']> {
    return this.store.saveIssue(...args);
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

  /** Store a briefing, replacing the one for the same slot and day. */
  async saveBriefing(
    ...args: Parameters<EditionsRepository['saveBriefing']>
  ): ReturnType<EditionsRepository['saveBriefing']> {
    return this.store.saveBriefing(...args);
  }

  /** One of a person's briefings by id. */
  async getBriefing(
    ...args: Parameters<EditionsRepository['getBriefing']>
  ): ReturnType<EditionsRepository['getBriefing']> {
    return this.store.getBriefing(...args);
  }

  /** Store (or replace) a custom edition's paper for one day. */
  async saveEditionIssue(
    ...args: Parameters<EditionsRepository['saveEditionIssue']>
  ): ReturnType<EditionsRepository['saveEditionIssue']> {
    return this.store.saveEditionIssue(...args);
  }

  /**
   * A person's stored issues, newest first: at most `limit`, each before the
   * date `before` when given.
   */
  async listIssues(
    ...args: Parameters<EditionsRepository['listIssues']>
  ): ReturnType<EditionsRepository['listIssues']> {
    return this.store.listIssues(...args);
  }

  /** Every custom edition, for the daily run to lay out. */
  async allCustomEditions(
    ...args: Parameters<EditionsRepository['allCustomEditions']>
  ): ReturnType<EditionsRepository['allCustomEditions']> {
    return this.store.allCustomEditions(...args);
  }

  /**
   * Briefings newest first, at most `limit`, each with a smaller id than
   * `before` when given: one person's (`userId`), or everyone's.
   */
  async listBriefings(
    ...args: Parameters<EditionsRepository['listBriefings']>
  ): ReturnType<EditionsRepository['listBriefings']> {
    return this.store.listBriefings(...args);
  }
}
