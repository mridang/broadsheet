import { describe, expect, it } from '@jest/globals';

import {
  CUSTOM_SECTIONS,
  GLOBAL_SECTIONS,
  PERSONAL_SECTIONS,
  SECTION_GUIDE,
} from '@/domain/modules/composer/model';
import {
  CUSTOM_SECTIONS as SECTION_CUSTOM,
  GLOBAL_SECTIONS as SECTION_GLOBAL,
  PERSONAL_SECTIONS as SECTION_PERSONAL,
} from '@/domain/modules/sections';

describe('composer model', () => {
  it('copies the section lists of the sections module', () => {
    expect(PERSONAL_SECTIONS).toEqual(SECTION_PERSONAL);
    expect(GLOBAL_SECTIONS).toEqual(SECTION_GLOBAL);
    expect(CUSTOM_SECTIONS).toEqual(SECTION_CUSTOM);
  });

  it('heads every personal and global section', () => {
    for (const key of [...PERSONAL_SECTIONS, ...GLOBAL_SECTIONS]) {
      expect(SECTION_GUIDE[key][0]).not.toBe('');
    }
  });
});
