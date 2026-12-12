/**
 * @packageDocumentation
 *
 * The names of a briefing's sections and the order they print in: the personal
 * sections the paper files a story under by itself, the site-wide sections every
 * reader shares, and the reader's own keyword sections. This module is the owner
 * of those names. The briefing and composer modules keep copies of the lists,
 * because they cannot import this module, and their tests check the copies
 * against these.
 */

/**
 * The personal sections, in the order a story is filed under the first that
 * fits.
 */
export const PERSONAL_SECTIONS = [
  'widely_covered',
  'infrequent',
  'follow_up',
  'classifier_match',
  'long_read',
  'top_stories',
] as const;

/** The site-wide sections, from what everyone reads and saves. */
export const GLOBAL_SECTIONS = [
  'widely_read',
  'long_reads',
  'good_reads',
  'global_shared',
] as const;

/** The reader's own keyword sections, one per prompt they wrote. */
export const CUSTOM_SECTIONS = [
  'custom_1',
  'custom_2',
  'custom_3',
  'custom_4',
  'custom_5',
] as const;

/** Every section a story can be filed under. */
export const CATEGORIES = [
  ...PERSONAL_SECTIONS,
  ...GLOBAL_SECTIONS,
  ...CUSTOM_SECTIONS,
] as const;

/** One section a briefing story is filed under. */
export type Category = (typeof CATEGORIES)[number];

/** A section the paper files a story under by itself. */
export type PersonalSection = (typeof PERSONAL_SECTIONS)[number];

/** A section every reader of the paper shares. */
export type GlobalSection = (typeof GLOBAL_SECTIONS)[number];

/** A section a reader fills with one of their own keyword prompts. */
export type CustomSection = (typeof CUSTOM_SECTIONS)[number];

/** The order sections print in when the reader chose none. */
export const DEFAULT_SECTION_ORDER: readonly Category[] = [
  'top_stories',
  'widely_covered',
  'infrequent',
  'follow_up',
  'classifier_match',
  'long_read',
  ...GLOBAL_SECTIONS,
  ...CUSTOM_SECTIONS,
];

/**
 * The section settings a reader who never chose an order starts from. The
 * preferences module owns the full defaults; this copies the one field the
 * section rules read, and the sections test checks it against that module.
 */
export const DEFAULT_PREFERENCES = { briefing_section_order: null } as const;

/** What a stored briefing keeps about one story it covers. */
export interface BriefedStory {
  readonly id: number;
  readonly category: Category;
}
