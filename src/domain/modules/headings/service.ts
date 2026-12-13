/**
 * @packageDocumentation
 *
 * What callers ask of the headings module: the sections a person groups their feeds under, their nesting and their order. Each method is one thing a caller wants done, answered by the module's repository, so a caller never touches the table.
 */

import type { HeadingsRepository } from '@/domain/modules/headings/repository';

/** The one way into the headings module's data. It adds no rules of its own yet. */
export class HeadingsService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: HeadingsRepository) {}

  /**
   * The person's sections, in the order they go down the page: each section
   * by position, followed by the sections nested under it.
   */
  async listSections(
    ...args: Parameters<HeadingsRepository['listSections']>
  ): ReturnType<HeadingsRepository['listSections']> {
    return this.store.listSections(...args);
  }

  /** The person's section with this id, or undefined when it is not theirs. */
  async getSection(
    ...args: Parameters<HeadingsRepository['getSection']>
  ): ReturnType<HeadingsRepository['getSection']> {
    return this.store.getSection(...args);
  }

  /**
   * Add a section, under `parentId` when given; without a position it goes
   * after its siblings.
   */
  async addSection(
    ...args: Parameters<HeadingsRepository['addSection']>
  ): ReturnType<HeadingsRepository['addSection']> {
    return this.store.addSection(...args);
  }

  /**
   * Rename, reorder or move a section under another. Undefined when it is not
   * the person's. Checking that a new parent is theirs and not the section or
   * one under it is {@link canNestUnder}'s job.
   */
  async updateSection(
    ...args: Parameters<HeadingsRepository['updateSection']>
  ): ReturnType<HeadingsRepository['updateSection']> {
    return this.store.updateSection(...args);
  }

  /**
   * Whether section `id` (undefined for a new one) may nest under `parentId`:
   * the parent is the person's, and is neither the section nor one nested
   * under it.
   */
  async canNestUnder(
    ...args: Parameters<HeadingsRepository['canNestUnder']>
  ): ReturnType<HeadingsRepository['canNestUnder']> {
    return this.store.canNestUnder(...args);
  }
}
