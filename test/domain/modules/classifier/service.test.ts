import { describe, expect, it } from '@jest/globals';

import { ClassifierService } from '@/domain/modules/classifier';
import { verdict } from '@/domain/render/tiers';
import { fixtureArticle } from '../../fixtures';
import type { Training } from '@/domain/modules/classifier';

const training: Training[] = [
  { kind: 'title', value: 'rust', score: 1 },
  { kind: 'title', value: 'cats', score: -1 },
];

const classifier = new ClassifierService({ verdict });

describe('ClassifierService.countVerdicts', () => {
  it('counts liked, neutral and disliked stories', () => {
    expect(
      classifier.countVerdicts(
        ['Rust', 'Go', 'Cats', 'Rust 2'].map((title) => ({
          title,
          source: null,
        })),
        training,
      ),
    ).toEqual({ focus: 2, neutral: 1, hidden: 1 });
  });

  it('counts nothing for no stories', () => {
    expect(classifier.countVerdicts([], training)).toEqual({
      focus: 0,
      neutral: 0,
      hidden: 0,
    });
  });
});

describe('ClassifierService.feedVerdictCounts', () => {
  it('lets a matched AI prompt decide', () => {
    const story = fixtureArticle({ id: 3, title: 'Cats', source: null });
    expect(
      classifier.feedVerdictCounts(
        [story],
        { id: 1, section_id: null },
        [...training, { id: 9, kind: 'prompt', value: 'pets', score: 1 }],
        new Map([[3, new Set([9])]]),
      ),
    ).toEqual({ focus: 1, neutral: 0, hidden: 0 });
  });
});
