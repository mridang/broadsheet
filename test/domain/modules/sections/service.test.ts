import { describe, expect, it } from '@jest/globals';

import { SectionsService } from '@/domain/modules/sections';
import { fixtureArticle } from '../../fixtures';
import type { Category } from '@/domain/modules/sections';
import type { Choice } from '@/domain/modules/briefing';

const sections = new SectionsService();

const pick = (category: Category): Choice => ({
  candidate: {
    article: fixtureArticle({ id: 1 }),
    liked: false,
    matches: [],
    read: false,
    coverage: 1,
    also: [],
    monthly: 100,
    followed_up: false,
  },
  category,
});

describe('sectionsOf', () => {
  it('lists the sections in print order', () => {
    expect(
      sections.sectionsOf([pick('widely_covered'), pick('top_stories')]),
    ).toEqual(['top_stories', 'widely_covered']);
  });
});

describe('sectionOn', () => {
  const sectionPrefs = { briefing_sections: {}, briefing_prompts: [] };

  it('keeps top stories on even when turned off', () => {
    expect(
      sections.sectionOn('top_stories', {
        ...sectionPrefs,
        briefing_sections: { top_stories: false },
      }),
    ).toBe(true);
  });

  it('turns a section off', () => {
    expect(
      sections.sectionOn('long_read', {
        ...sectionPrefs,
        briefing_sections: { long_read: false },
      }),
    ).toBe(false);
    expect(sections.sectionOn('long_read', sectionPrefs)).toBe(true);
  });

  it('turns a keyword section on only with its prompt', () => {
    expect(sections.sectionOn('custom_1', sectionPrefs)).toBe(false);
    expect(
      sections.sectionOn('custom_1', {
        ...sectionPrefs,
        briefing_prompts: ['rust'],
      }),
    ).toBe(true);
  });
});

describe('sectionOrder', () => {
  it('puts the reader’s order first and the rest after', () => {
    const order = sections.sectionOrder({
      briefing_section_order: ['long_read', 'nope'],
    });
    expect(order[0]).toBe('long_read');
    expect(order).not.toContain('nope');
    expect(new Set(order).size).toBe(order.length);
  });
});

describe('allocate', () => {
  it('gives the first section most and the last the rest', () => {
    expect([
      ...sections.allocate(10, ['top_stories', 'long_read', 'infrequent']),
    ]).toEqual([
      ['top_stories', 5],
      ['long_read', 3],
      ['infrequent', 2],
    ]);
  });

  it('gives each section at least one while the budget lasts', () => {
    expect([
      ...sections.allocate(2, ['top_stories', 'long_read', 'infrequent']),
    ]).toEqual([
      ['top_stories', 1],
      ['long_read', 1],
      ['infrequent', 0],
    ]);
  });

  it('is empty with no sections', () => {
    expect(sections.allocate(5, []).size).toBe(0);
  });
});

describe('customSection', () => {
  it('names the section for the nth prompt, and the last for any beyond five', () => {
    expect(sections.customSection(0)).toBe('custom_1');
    expect(sections.customSection(4)).toBe('custom_5');
    expect(sections.customSection(9)).toBe('custom_5');
  });
});

describe('parseStories', () => {
  it('reads back stored stories', () => {
    expect(sections.parseStories('[{"id":1,"category":"long_read"}]')).toEqual([
      { id: 1, category: 'long_read' },
    ]);
  });

  it.each([
    null,
    '{',
    '{}',
    '[{"id":"1","category":"long_read"}]',
    '[{"id":1,"category":"x"}]',
  ])('reads nothing from %s', (stored) => {
    expect(sections.parseStories(stored)).toEqual([]);
  });
});
