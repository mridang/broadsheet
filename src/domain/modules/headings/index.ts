/**
 * @packageDocumentation
 *
 * Headings: the sections a person groups their feeds under. A heading has a name, a
 * position and an optional parent, so headings nest, and an optional icon and
 * mark-read setting. The module owns the `sections` table and the rules that keep
 * the nesting a tree: `SectionTree` gives the page order and each section's path.
 *
 * @example
 * ```ts
 * const headings = new HeadingsService(new HeadingsRepository(db));
 * const ordered = new SectionTree().order(await headings.listSections(userId));
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own table, and it
 * calls no other module, so `ports.ts` declares no interface.
 */

export { HeadingsRepository } from '@/domain/modules/headings/repository';
export { HeadingsService } from '@/domain/modules/headings/service';
export type { HeadingsPorts } from '@/domain/modules/headings/ports';
export type { Section, SectionChanges } from '@/domain/modules/headings/model';
export { SectionTree } from '@/domain/modules/headings/model';
