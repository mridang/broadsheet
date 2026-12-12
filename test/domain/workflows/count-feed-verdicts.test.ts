import { beforeEach, describe, expect, it } from '@jest/globals';

import { dataServices } from '@/domain/data';
import { createDatabase } from '@/domain/db/client';
import { ClassifierService } from '@/domain/modules/classifier';
import { verdict } from '@/domain/render/tiers';
import { CountFeedVerdicts } from '@/domain/workflows/count-feed-verdicts';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { Data } from '@/domain/data';

describe('CountFeedVerdicts', () => {
  let repo: Data;

  beforeEach(() => {
    repo = dataServices(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));
  });

  it('leaves out the stories the person has read', async () => {
    const countFeedVerdicts = new CountFeedVerdicts(
      repo.models.reading,
      repo.filters,
      new ClassifierService({ verdict }),
    );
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
    expect(await countFeedVerdicts.count(user.id, feed)).toEqual({
      focus: 0,
      neutral: 1,
      hidden: 0,
    });
  });
});
