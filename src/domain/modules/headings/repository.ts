/**
 * @packageDocumentation
 *
 * The headings module's data access: the sections a person groups their feeds under. Reads and writes only the `sections` table.
 */

import { and, asc, eq } from 'drizzle-orm';
import { sections } from '@/domain/db/schema';
import { SectionTree } from '@/domain/modules/headings/model';
import type { Database } from '@/domain/db/client';
import type { Section, SectionChanges } from '@/domain/modules/headings/model';

const sectionTree = new SectionTree();

/** Reads and writes the `sections` table, which this module owns. */
export class HeadingsRepository {
  constructor(readonly db: Database) {}

  /**
   * The person's sections, in the order they go down the page: each section
   * by position, followed by the sections nested under it.
   */
  async listSections(userId: number): Promise<Section[]> {
    const rows = await this.db
      .select()
      .from(sections)
      .where(eq(sections.user_id, userId))
      .orderBy(asc(sections.position), asc(sections.id));
    return sectionTree.order(rows);
  }
  /** The person's section with this id, or undefined when it is not theirs. */
  async getSection(userId: number, id: number): Promise<Section | undefined> {
    return this.db.query.sections.findFirst({
      where: and(eq(sections.id, id), eq(sections.user_id, userId)),
    });
  }
  /**
   * Add a section, under `parentId` when given; without a position it goes
   * after its siblings.
   */
  async addSection(
    userId: number,
    name: string,
    position?: number,
    parentId: number | null = null,
  ): Promise<Section> {
    const existing =
      position === undefined ? await this.listSections(userId) : [];
    const at =
      position ??
      existing
        .filter((s) => s.parent_id === parentId)
        .reduce((last, s) => Math.max(last, s.position + 1), 0);
    const rows = await this.db
      .insert(sections)
      .values({ user_id: userId, name, position: at, parent_id: parentId })
      .returning();
    return rows[0]!;
  }
  /**
   * Rename, reorder or move a section under another. Undefined when it is not
   * the person's. Checking that a new parent is theirs and not the section or
   * one under it is {@link canNestUnder}'s job.
   */
  async updateSection(
    userId: number,
    id: number,
    changes: SectionChanges,
  ): Promise<Section | undefined> {
    if (Object.values(changes).some((v) => v !== undefined)) {
      await this.db
        .update(sections)
        .set(changes)
        .where(and(eq(sections.id, id), eq(sections.user_id, userId)));
    }
    return this.getSection(userId, id);
  }
  /**
   * Whether section `id` (undefined for a new one) may nest under `parentId`:
   * the parent is the person's, and is neither the section nor one nested
   * under it.
   */
  async canNestUnder(
    userId: number,
    id: number | undefined,
    parentId: number,
  ): Promise<boolean> {
    const all = await this.listSections(userId);
    const parents = new Map(all.map((s) => [s.id, s.parent_id]));
    if (!parents.has(parentId)) {
      return false;
    }
    const reaches = (at: number | null | undefined): boolean =>
      at === null || at === undefined
        ? false
        : at === id || reaches(parents.get(at));
    return !reaches(parentId);
  }
}
