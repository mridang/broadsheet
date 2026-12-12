import { describe, expect, it } from '@jest/globals';
import { coverageBoost, weight } from '@/domain/render/tiers';

import {
  BriefingService,
  MIN_BRIEFED,
  PER_SOURCE,
} from '@/domain/modules/briefing';
import { SectionsService } from '@/domain/modules/sections';
import { fixtureArticle } from '../../fixtures';
import type { Article } from '@/domain/modules/articles';
import type { Candidate, Choice } from '@/domain/modules/briefing';

const briefing = new BriefingService({
  sections: new SectionsService(),
  scores: { weight, coverageBoost },
});

function article(over: Partial<Article>): Article {
  return fixtureArticle({
    url: 'https://example.com/a',
    title: 'A',
    source: 'Example',
    image: '',
    favicon: '',
    summary: '',
    published_at: '',
    edition: '2026-11-01',
    fetched_at: '',
    ...over,
  });
}

function candidate(over: Partial<Candidate> & { id?: number } = {}): Candidate {
  const { id = 1, ...rest } = over;
  return {
    article: article({ id, source_id: id, url: `https://example.com/${id}` }),
    liked: false,
    matches: [],
    read: false,
    coverage: 1,
    also: [],
    monthly: 100,
    followed_up: false,
    ...rest,
  };
}

const prefs = {
  briefing_story_count: 5,
  briefing_read_filter: 'unread' as const,
  briefing_length: 'medium' as const,
  briefing_style: 'bullets' as const,
};

const ids = (picks: readonly Choice[]) =>
  picks.map((p) => p.candidate.article.id);

describe('infrequentBoost', () => {
  it('doubles a source that published nothing and fades out at 30', () => {
    expect(briefing.infrequentBoost(0)).toBe(2);
    expect(briefing.infrequentBoost(15)).toBe(1.5);
    expect(briefing.infrequentBoost(30)).toBe(1);
    expect(briefing.infrequentBoost(31)).toBe(1);
  });
});

describe('briefingScore', () => {
  it('ranks a like and wider coverage higher', () => {
    expect(briefing.briefingScore(candidate({ liked: true }))).toBeGreaterThan(
      briefing.briefingScore(candidate()),
    );
    expect(briefing.briefingScore(candidate({ coverage: 3 }))).toBeGreaterThan(
      briefing.briefingScore(candidate()),
    );
  });
});

describe('selectStories', () => {
  const five = [1, 2, 3, 4, 5].map((id) =>
    candidate({ id, article: article({ id, source_id: id, points: id }) }),
  );

  it('takes the best stories up to the count', () => {
    expect(
      ids(briefing.selectStories(five, { ...prefs, briefing_story_count: 3 })),
    ).toEqual([5, 4, 3]);
  });

  it('covers unread stories when enough are unread', () => {
    const picks = briefing.selectStories(
      [
        ...five.slice(0, 3),
        candidate({
          id: 9,
          read: true,
          article: article({ id: 9, source_id: 9, points: 999 }),
        }),
      ],
      prefs,
    );
    expect(ids(picks)).not.toContain(9);
  });

  it('lets read stories back in when too few are unread', () => {
    const picks = briefing.selectStories(
      [
        candidate({ id: 1 }),
        candidate({ id: 2, read: true }),
        candidate({ id: 3, read: true }),
      ],
      prefs,
    );
    expect(picks).toHaveLength(3);
  });

  it(`takes at most ${PER_SOURCE} stories from one source`, () => {
    const same = [1, 2, 3, 4, 5].map((id) =>
      candidate({ id, article: article({ id, source_id: 1 }) }),
    );
    expect(briefing.selectStories(same, prefs)).toHaveLength(PER_SOURCE);
  });

  it('covers only liked stories with the focus filter', () => {
    const picks = briefing.selectStories(
      [...five, ...[6, 7, 8].map((id) => candidate({ id, liked: true }))],
      { ...prefs, briefing_read_filter: 'focus' },
    );
    expect(ids(picks).toSorted((a, b) => a - b)).toEqual([6, 7, 8]);
  });

  it(`writes nothing for fewer than ${MIN_BRIEFED} stories`, () => {
    expect(briefing.selectStories(five.slice(0, 2), prefs)).toEqual([]);
  });

  it('gives each pick the first category that fits', () => {
    const picks = briefing.selectStories(
      [
        candidate({
          id: 1,
          coverage: 3,
          article: article({ id: 1, cluster_id: 7, points: 90 }),
        }),
        candidate({
          id: 2,
          coverage: 2,
          article: article({ id: 2, source_id: 2, cluster_id: 7, points: 80 }),
        }),
        candidate({ id: 3, monthly: 4 }),
        candidate({ id: 4, followed_up: true }),
        candidate({ id: 5, liked: true }),
        candidate({
          id: 6,
          article: article({
            id: 6,
            source_id: 6,
            body_text: 'w '.repeat(900),
          }),
        }),
        candidate({ id: 7 }),
      ],
      { ...prefs, briefing_story_count: 10 },
    );
    const of = new Map(picks.map((p) => [p.candidate.article.id, p.category]));
    expect(of.get(1)).toBe('widely_covered');
    expect(of.get(2)).not.toBe('widely_covered');
    expect(of.get(3)).toBe('infrequent');
    expect(of.get(4)).toBe('follow_up');
    expect(of.get(5)).toBe('classifier_match');
    expect(of.get(6)).toBe('long_read');
    expect(of.get(7)).toBe('top_stories');
  });
});

describe('selectStories with the reader’s settings', () => {
  const many = [1, 2, 3, 4, 5, 6].map((id) =>
    candidate({ id, article: article({ id, source_id: id, points: id }) }),
  );

  it('covers only stories from liked sources with the focus filter', () => {
    const chosen = briefing.selectStories(
      [
        ...many,
        ...[7, 8, 9].map((id) => candidate({ id, source_liked: true })),
      ],
      { ...prefs, briefing_read_filter: 'focus' },
    );
    expect(ids(chosen).toSorted((a, b) => a - b)).toEqual([7, 8, 9]);
  });

  it('covers read stories when the reader includes them', () => {
    const read = candidate({
      id: 9,
      read: true,
      article: article({ id: 9, source_id: 9, points: 999 }),
    });
    expect(
      ids(
        briefing.selectStories([...many, read], {
          ...prefs,
          briefing_include_read: true,
        }),
      ),
    ).toContain(9);
  });

  it('files a story under top stories when its section is off', () => {
    const long = candidate({
      id: 9,
      article: article({
        id: 9,
        source_id: 9,
        points: 999,
        body_text: 'w '.repeat(900),
      }),
    });
    const chosen = briefing.selectStories([...many, long], {
      ...prefs,
      briefing_sections: { long_read: false },
    });
    expect(chosen.find((p) => p.candidate.article.id === 9)?.category).toBe(
      'top_stories',
    );
  });

  it('prints the sections in the reader’s order', () => {
    const long = candidate({
      id: 9,
      article: article({ id: 9, source_id: 9, body_text: 'w '.repeat(900) }),
    });
    const chosen = briefing.selectStories([...many, long], {
      ...prefs,
      briefing_section_order: ['long_read', 'top_stories'],
    });
    expect(chosen[0]?.category).toBe('long_read');
  });

  it('adds keyword stories beyond the budget, at most two a prompt', () => {
    const found = [20, 21, 22].map((id) => candidate({ id }));
    const chosen = briefing.selectStories(
      many,
      { ...prefs, briefing_prompts: ['rust'] },
      new Map([['custom_1', found]]),
    );
    expect(chosen.filter((p) => p.category === 'custom_1')).toHaveLength(2);
    expect(chosen).toHaveLength(7);
  });

  it('leaves out a keyword section with no prompt', () => {
    const chosen = briefing.selectStories(
      many,
      prefs,
      new Map([['custom_1', [candidate({ id: 20 })]]]),
    );
    expect(chosen.some((p) => p.category === 'custom_1')).toBe(false);
  });

  it('adds up to three unread site-wide stories per section', () => {
    const everyone = [30, 31, 32, 33].map((id) => candidate({ id }));
    const chosen = briefing.selectStories(
      many,
      prefs,
      new Map([
        ['widely_read', [...everyone, candidate({ id: 40, read: true })]],
      ]),
    );
    expect(ids(chosen.filter((p) => p.category === 'widely_read'))).toEqual([
      30, 31, 32,
    ]);
  });

  it('turns off a site-wide section', () => {
    const chosen = briefing.selectStories(
      many,
      { ...prefs, briefing_sections: { widely_read: false } },
      new Map([['widely_read', [candidate({ id: 30 })]]]),
    );
    expect(chosen.some((p) => p.category === 'widely_read')).toBe(false);
  });

  it('never repeats a story another section covers', () => {
    const chosen = briefing.selectStories(
      many,
      prefs,
      new Map([['widely_read', [many[5]!]]]),
    );
    expect(ids(chosen).filter((id) => id === 6)).toHaveLength(1);
  });

  it('takes a lower minimum when given one', () => {
    expect(
      briefing.selectStories(many.slice(0, 1), prefs, undefined, 1),
    ).toHaveLength(1);
  });
});
