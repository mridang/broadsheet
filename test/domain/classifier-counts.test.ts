import { beforeEach, describe, expect, it } from '@jest/globals';

import {
  countVerdicts,
  feedClassifierCounts,
  feedVerdictCounts,
} from '@/domain/classifier-counts';
import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../helpers/db/migrations';
import { sqliteD1 } from '../helpers/db/sqlite-d1';
import { fixtureArticle } from './fixtures';
import type { Data } from '@/domain/services';
import type { Training } from '@/domain/render/tiers';

const training: Training[] = [
  { kind: 'title', value: 'rust', score: 1 },
  { kind: 'title', value: 'cats', score: -1 },
];

describe('countVerdicts', () => {
  it('counts liked, neutral and disliked stories', () => {
    expect(
      countVerdicts(
        ['Rust', 'Go', 'Cats', 'Rust 2'].map((title) => ({
          title,
          source: null,
        })),
        training,
      ),
    ).toEqual({ focus: 2, neutral: 1, hidden: 1 });
  });

  it('counts nothing for no stories', () => {
    expect(countVerdicts([], training)).toEqual({
      focus: 0,
      neutral: 0,
      hidden: 0,
    });
  });
});

describe('feedVerdictCounts', () => {
  it('lets a matched AI prompt decide', () => {
    const story = fixtureArticle({ id: 3, title: 'Cats', source: null });
    expect(
      feedVerdictCounts(
        [story],
        { id: 1, section_id: null },
        [...training, { id: 9, kind: 'prompt', value: 'pets', score: 1 }],
        new Map([[3, new Set([9])]]),
      ),
    ).toEqual({ focus: 1, neutral: 0, hidden: 0 });
  });
});

describe('feedClassifierCounts', () => {
  let repo: Data;

  beforeEach(() => {
    repo = dataServices(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));
  });

  it('leaves out the stories the person has read', async () => {
    const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
    const feed = (await repo.models.feeds.addFeed(
      user.id,
      'https://a.test/f',
    ))!;
    await repo.models.reading.writeEdition(
      feed.source_id,
      '2026-10-02',
      ['Rust', 'Go'].map((title, index) => ({
        url: `https://x/${index}`,
        title,
        source: 'Src',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      })),
    );
    await repo.filters.addClassifier(user.id, {
      kind: 'title',
      value: 'rust',
      score: 1,
    });
    const dayArticles = await repo.articles.sourceArticles(
      feed.source_id,
      '2026-10-02',
    );
    const rust = dayArticles.find((a) => a.title === 'Rust');
    await repo.models.reading.markRead(user.id, rust!.id);
    expect(await feedClassifierCounts(repo, user.id, feed)).toEqual({
      focus: 0,
      neutral: 1,
      hidden: 0,
    });
  });
});
