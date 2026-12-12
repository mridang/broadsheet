import { beforeEach, describe, expect, it } from '@jest/globals';
import { formatEdition, hostOf } from '@/domain/render/tiers';

import { dataServices } from '@/domain/data';
import { createDatabase } from '@/domain/db/client';
import { SchedulesService } from '@/domain/modules/schedules';
import { BuildCandidates } from '@/domain/workflows/build-candidates';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { Data } from '@/domain/data';
import type { Article } from '@/domain/modules/articles';

const today = new Date().toISOString().slice(0, 10);
const schedules = new SchedulesService({ format: { hostOf, formatEdition } });

describe('BuildCandidates', () => {
  let repo: Data;
  let stories: Article[];
  let build: BuildCandidates;
  let uid: number;

  beforeEach(async () => {
    repo = dataServices(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));
    build = new BuildCandidates(
      repo.filters,
      repo.models.reading,
      repo.articles,
    );
    const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
    uid = user.id;
    const feed = (await repo.models.feeds.addFeed(
      uid,
      'https://x.test/rss',
      'X',
    ))!;
    await repo.models.reading.writeEdition(
      feed.source_id,
      today,
      [1, 2].map((n) => ({
        url: `https://x.test/${n}`,
        title: `Story ${n}`,
        source: 'X',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: n,
      })),
    );
    stories = await repo.articles.articlesByIds([1, 2]);
  });

  it('leaves out the stories at covered addresses', async () => {
    const candidates = await build.run(
      uid,
      schedules.clusterEntries(stories),
      today,
      new Set([stories[0]!.url]),
    );
    expect(candidates.map((c) => c.article.url)).toEqual([stories[1]!.url]);
  });

  it('counts the stories its source published since the month start', async () => {
    const candidates = await build.run(
      uid,
      schedules.clusterEntries(stories),
      today,
    );
    expect(candidates.map((c) => c.monthly)).toEqual([2, 2]);
  });

  it('marks the stories the reader has opened', async () => {
    await repo.models.reading.markRead(uid, stories[0]!.id);
    const candidates = await build.run(
      uid,
      schedules.clusterEntries(stories),
      today,
    );
    expect(candidates.map((c) => c.read)).toEqual([true, false]);
  });
});
