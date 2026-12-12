import { describe, expect, it } from '@jest/globals';

import {
  CATEGORIES,
  DEFAULT_PREFERENCES,
  DEFAULT_SECTION_ORDER,
  GLOBAL_SECTIONS,
  PERSONAL_SECTIONS,
} from '@/domain/modules/sections/model';
import { DEFAULT_PREFERENCES as PREFERENCE_DEFAULTS } from '@/domain/modules/preferences';

describe('sections model', () => {
  it('keeps the section order default equal to the preferences default', () => {
    expect(DEFAULT_PREFERENCES.briefing_section_order).toEqual(
      PREFERENCE_DEFAULTS.briefing_section_order,
    );
  });

  it('lists every section once in the default order', () => {
    expect(new Set(DEFAULT_SECTION_ORDER)).toEqual(new Set(CATEGORIES));
  });

  it('builds the category list from the personal and global sections', () => {
    expect(CATEGORIES.slice(0, PERSONAL_SECTIONS.length)).toEqual(
      PERSONAL_SECTIONS,
    );
    expect(
      CATEGORIES.slice(
        PERSONAL_SECTIONS.length,
        PERSONAL_SECTIONS.length + GLOBAL_SECTIONS.length,
      ),
    ).toEqual(GLOBAL_SECTIONS);
  });
});
