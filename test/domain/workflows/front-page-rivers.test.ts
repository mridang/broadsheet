import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { riverServices } from '../../helpers/paper';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';

const DAY = '2026-11-01';

let db: Database;
let repo: Data;
let uid: number;
let feedId: number;

const story = (n: number, title: string) => ({
  url: `https://r.test/${n}`,
  title,
  source: '',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: 0,
});

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  repo = riverServices(db).repo;
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
  uid = user.id;
  const feed = (await repo.models.feeds.addFeed(
    uid,
    'https://r.test/rss',
    'R',
  ))!;
  feedId = feed.id;
  await repo.models.reading.writeEdition(feed.source_id, DAY, [
    story(1, 'Rust one'),
    story(2, 'Go two'),
  ]);
});

describe('FrontPageRivers', () => {
  it('fills each pinned river and offers what another could list', async () => {
    const { rivers, frontPageRivers, listRiverChoices } = riverServices(db);
    await rivers.place(uid, {
      river_id: `feed:${feedId}`,
      side: 'right',
      position: 0,
    });
    await rivers.place(uid, {
      river_id: 'search:99',
      side: 'left',
      position: 0,
    });
    const { rivers: pinned, options } = await frontPageRivers.run(uid);
    expect(pinned.map((r) => [r.label, r.stories.length])).toEqual([['R', 2]]);
    const choices = await listRiverChoices.run(uid);
    const optionIds = options.map((o) => o.river_id);
    expect(optionIds).toEqual(choices.map((o) => o.river_id));
    expect(optionIds).toContain('saves');
  });
});
