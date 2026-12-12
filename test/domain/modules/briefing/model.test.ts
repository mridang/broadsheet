import { describe, expect, it } from '@jest/globals';

import {
  CUSTOM_SECTIONS,
  GLOBAL_SECTIONS,
  PERSONAL_SECTIONS,
  SELECTION_DEFAULTS,
  StoryLength,
} from '@/domain/modules/briefing/model';
import { DEFAULT_PREFERENCES } from '@/domain/modules/preferences';
import {
  CUSTOM_SECTIONS as SECTION_CUSTOM,
  GLOBAL_SECTIONS as SECTION_GLOBAL,
  PERSONAL_SECTIONS as SECTION_PERSONAL,
} from '@/domain/modules/sections';
import type { Category } from '@/domain/modules/briefing/model';
import type { Category as SectionCategory } from '@/domain/modules/sections';

describe('briefing model', () => {
  it('copies the section lists of the sections module', () => {
    expect(PERSONAL_SECTIONS).toEqual(SECTION_PERSONAL);
    expect(GLOBAL_SECTIONS).toEqual(SECTION_GLOBAL);
    expect(CUSTOM_SECTIONS).toEqual(SECTION_CUSTOM);
  });

  it('takes each section name exactly as the sections module names it', () => {
    const fromSections: SectionCategory = 'top_stories';
    const copied: Category = fromSections;
    const back: SectionCategory = copied;
    expect(PERSONAL_SECTIONS).toContain(back);
  });

  it('keeps the selection defaults equal to the preferences defaults', () => {
    expect(SELECTION_DEFAULTS.briefing_include_read).toBe(
      DEFAULT_PREFERENCES.briefing_include_read,
    );
    expect(SELECTION_DEFAULTS.briefing_sections).toEqual(
      DEFAULT_PREFERENCES.briefing_sections,
    );
    expect(SELECTION_DEFAULTS.briefing_section_order).toEqual(
      DEFAULT_PREFERENCES.briefing_section_order,
    );
    expect(SELECTION_DEFAULTS.briefing_prompts).toEqual(
      DEFAULT_PREFERENCES.briefing_prompts,
    );
  });

  it('counts the words of a body, or of a summary when there is no body', () => {
    const length = new StoryLength();
    expect(length.words({ body_text: 'one two  three', summary: 'x' })).toBe(3);
    expect(length.words({ body_text: null, summary: 'four five' })).toBe(2);
    expect(length.words({ body_text: '', summary: null })).toBe(0);
  });
});
