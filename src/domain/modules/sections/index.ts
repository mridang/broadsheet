/**
 * @packageDocumentation
 *
 * The sections of a briefing (the editor's headings for its stories): which
 * ones a reader has switched on, the order they print in, how the story budget
 * is shared among them, and the stored list of stories a briefing keeps under
 * each. The section names and their order are shared constants, so every other
 * module that files a story under a section reads them from here.
 *
 * @example
 * ```ts
 * const sections = new SectionsService();
 * const order = sections.sectionOrder({ briefing_section_order: null });
 * const stories = sections.parseStories(storedBriefing.stories);
 * ```
 */

export {
  CATEGORIES,
  CUSTOM_SECTIONS,
  DEFAULT_SECTION_ORDER,
  GLOBAL_SECTIONS,
  PERSONAL_SECTIONS,
} from '@/domain/shared/shapes';
export type {
  BriefedStory,
  Category,
  CustomSection,
  GlobalSection,
  PersonalSection,
} from '@/domain/shared/shapes';
export type { SectionsPorts } from '@/domain/modules/sections/ports';
export { SectionsService } from '@/domain/modules/sections/service';
