/**
 * @packageDocumentation
 *
 * The sections of a briefing (the editor's headings for its stories): which
 * ones a reader has switched on, the order they print in, how the story budget
 * is shared among them, and the stored list of stories a briefing keeps under
 * each. The section names and their order are the shared constants of this
 * module; the briefing and composer modules keep copies of them and a test
 * keeps those copies equal to these.
 *
 * @example
 * ```ts
 * const sections = new SectionsService();
 * const order = sections.sectionOrder({ briefing_section_order: null });
 * const stories = sections.parseStories(storedBriefing.stories);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  CATEGORIES,
  CUSTOM_SECTIONS,
  DEFAULT_SECTION_ORDER,
  GLOBAL_SECTIONS,
  PERSONAL_SECTIONS,
} from '@/domain/modules/sections/model';
export type {
  BriefedStory,
  Category,
  CustomSection,
  GlobalSection,
  PersonalSection,
} from '@/domain/modules/sections/model';
export type {
  FiledStory,
  SectionsPorts,
} from '@/domain/modules/sections/ports';
export { SectionsService } from '@/domain/modules/sections/service';
