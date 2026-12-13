/**
 * @packageDocumentation
 *
 * What callers ask of the notes module: the briefings written for a person. Each method is one thing a caller wants done, answered by the module's repository, so a caller never touches the table.
 */

import type { NotesRepository } from '@/domain/modules/notes/repository';

/** The one way into the notes module's data. It adds no rules of its own yet. */
export class NotesService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: NotesRepository) {}

  /** Store a briefing, replacing the one for the same slot and day. */
  async saveBriefing(
    ...args: Parameters<NotesRepository['saveBriefing']>
  ): ReturnType<NotesRepository['saveBriefing']> {
    return this.store.saveBriefing(...args);
  }

  /** A person's briefing for a slot and day, if one was written. */
  async findBriefing(
    ...args: Parameters<NotesRepository['findBriefing']>
  ): ReturnType<NotesRepository['findBriefing']> {
    return this.store.findBriefing(...args);
  }

  /** One of a person's briefings by id. */
  async getBriefing(
    ...args: Parameters<NotesRepository['getBriefing']>
  ): ReturnType<NotesRepository['getBriefing']> {
    return this.store.getBriefing(...args);
  }

  /**
   * Briefings newest first, at most `limit`, each with a smaller id than
   * `before` when given: one person's (`userId`), or everyone's.
   */
  async listBriefings(
    ...args: Parameters<NotesRepository['listBriefings']>
  ): ReturnType<NotesRepository['listBriefings']> {
    return this.store.listBriefings(...args);
  }

  /**
   * The stories the person's briefings since `since` covered, leaving out
   * the one for `except` (a slot and local date) that is being written again.
   */
  async briefedSince(
    ...args: Parameters<NotesRepository['briefedSince']>
  ): ReturnType<NotesRepository['briefedSince']> {
    return this.store.briefedSince(...args);
  }
}
