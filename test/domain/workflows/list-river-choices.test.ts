import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { riverServices } from '../../helpers/paper';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';

let db: Database;
let repo: Data;
let uid: number;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  repo = riverServices(db).repo;
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
  uid = user.id;
});

describe('ListRiverChoices', () => {
  it('names the built-in rivers, then each of the person’s own things', async () => {
    const feed = (await repo.models.feeds.addFeed(
      uid,
      'https://r.test/rss',
      'R',
    ))!;
    const section = await repo.subscriptions.addSection(uid, 'Tech');
    await repo.filters.addSearch(uid, 'rust', null);
    const choices = await riverServices(db).listRiverChoices.run(uid);
    expect(choices).toEqual([
      { river_id: 'all', label: 'All stories' },
      { river_id: 'saves', label: 'Saved stories' },
      { river_id: `feed:${feed.id}`, label: 'R' },
      { river_id: `section:${section.id}`, label: 'Tech' },
      expect.objectContaining({ label: 'Search: rust' }),
    ]);
  });
});
