import { beforeEach, describe, expect, it } from '@jest/globals';

import { dataServices } from '@/domain/data';
import { createDatabase } from '@/domain/db/client';
import { RiversRepository } from '@/domain/modules/rivers';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import type { Database } from '@/domain/db/client';

let db: Database;
let uid: number;
let feedId: number;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  const repo = dataServices(db);
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
  uid = user.id;
  const feed = (await repo.models.feeds.addFeed(
    uid,
    'https://r.test/rss',
    'R',
  ))!;
  feedId = feed.id;
});

describe('RiversRepository', () => {
  it('pins a river, and changes what the river at a taken place lists', async () => {
    const rivers = new RiversRepository(db);
    const first = await rivers.place(uid, {
      river_id: 'all',
      side: 'left',
      position: 0,
    });
    expect(first.created).toBe(true);
    const moved = await rivers.place(uid, {
      river_id: 'saves',
      side: 'left',
      position: 0,
    });
    expect(moved).toMatchObject({
      created: false,
      river: { id: first.river.id, river_id: 'saves' },
    });
  });

  it('replaces every river, listing left then right in order', async () => {
    const rivers = new RiversRepository(db);
    await rivers.place(uid, { river_id: 'all', side: 'left', position: 0 });
    const list = await rivers.replace(uid, [
      { river_id: 'saves', side: 'right', position: 0 },
      { river_id: 'all', side: 'left', position: 1 },
      { river_id: `feed:${feedId}`, side: 'left', position: 0 },
    ]);
    expect(list.map((r) => r.river_id)).toEqual([
      `feed:${feedId}`,
      'all',
      'saves',
    ]);
  });

  it('closes the gap a removed river leaves in its column', async () => {
    const rivers = new RiversRepository(db);
    const [top] = await rivers.replace(uid, [
      { river_id: 'all', side: 'left', position: 0 },
      { river_id: 'saves', side: 'left', position: 1 },
      { river_id: `feed:${feedId}`, side: 'right', position: 0 },
    ]);
    expect(await rivers.remove(uid, top!.id)).toBe(true);
    const listed = await rivers.list(uid);
    expect(listed.map((r) => [r.river_id, r.side, r.position])).toEqual([
      ['saves', 'left', 0],
      [`feed:${feedId}`, 'right', 0],
    ]);
  });

  it('never removes another person’s river', async () => {
    const rivers = new RiversRepository(db);
    const { river } = await rivers.place(uid, {
      river_id: 'all',
      side: 'left',
      position: 0,
    });
    expect(await rivers.remove(uid + 1, river.id)).toBe(false);
    expect(await rivers.list(uid)).toHaveLength(1);
  });
});
