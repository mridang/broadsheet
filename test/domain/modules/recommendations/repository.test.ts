import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { RecommendationsRepository } from '@/domain/modules/recommendations';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let recommendations: RecommendationsRepository;

beforeEach(() => {
  recommendations = new RecommendationsRepository(
    createDatabase(sqliteD1(...APP_MIGRATIONS).d1),
  );
});

describe('addRecommendation', () => {
  it('puts a feed forward as pending', async () => {
    const row = await recommendations.addRecommendation(1, {
      url: 'https://a.test/rss',
      description: 'Good',
    });
    expect(row.status).toBe('pending');
    const pending = await recommendations.listRecommendations('pending');
    expect(pending.map((r) => r.id)).toEqual([row.id]);
  });
});

describe('decideRecommendation', () => {
  it('moves a recommendation from pending to approved', async () => {
    const row = await recommendations.addRecommendation(1, {
      url: 'https://a.test/rss',
      description: 'Good',
    });
    const decided = await recommendations.decideRecommendation(
      row.id,
      'approved',
    );
    expect(decided?.status).toBe('approved');
    expect(await recommendations.listRecommendations('pending')).toEqual([]);
    const approved = await recommendations.listRecommendations('approved');
    expect(approved.map((r) => r.id)).toEqual([row.id]);
  });

  it('is undefined for a recommendation that does not exist', async () => {
    expect(
      await recommendations.decideRecommendation(999, 'declined'),
    ).toBeUndefined();
  });
});
