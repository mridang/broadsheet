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

describe('ListRiverStories', () => {
  it('lists a feed, a saved search and every feed, newest first', async () => {
    const { search } = await repo.filters.addSearch(uid, 'rust', null);
    const { listRiverStories } = riverServices(db);
    const titles = async (riverId: string) => {
      const stories = await listRiverStories.run(uid, riverId, 5);
      return stories.map((a) => a.title);
    };
    expect(await titles(`feed:${feedId}`)).toEqual(['Go two', 'Rust one']);
    expect(await titles(`search:${search.id}`)).toEqual(['Rust one']);
    expect(await titles('all')).toEqual(['Go two', 'Rust one']);
  });

  it('lists a section’s feeds and the person’s saves', async () => {
    const section = await repo.subscriptions.addSection(uid, 'Tech');
    await repo.models.feeds.updateFeed(uid, feedId, { section_id: section.id });
    const [first] = await repo.models.feeds.searchArticles(uid, { limit: 1 });
    await repo.models.reading.saveArticle(uid, first!.id, []);
    const { listRiverStories } = riverServices(db);
    expect(
      await listRiverStories.run(uid, `section:${section.id}`, 1),
    ).toHaveLength(1);
    const saved = await listRiverStories.run(uid, 'saves', 5);
    expect(saved.map((a) => a.id)).toEqual([first!.id]);
  });

  it('lists a custom edition’s stories', async () => {
    const edition = await repo.editions.addCustomEdition(uid, {
      name: 'Rusty',
      query: 'rust',
    });
    const stories = await riverServices(db).listRiverStories.run(
      uid,
      `edition:${edition.id}`,
      5,
    );
    expect(stories.map((a) => a.title)).toEqual(['Rust one']);
  });

  it('lists nothing for what is gone or not the person’s', async () => {
    const { listRiverStories } = riverServices(db);
    expect(await listRiverStories.run(uid, 'search:99', 5)).toEqual([]);
    expect(await listRiverStories.run(uid + 1, `feed:${feedId}`, 5)).toEqual(
      [],
    );
    expect(await listRiverStories.run(uid, 'nonsense', 5)).toEqual([]);
  });
});
