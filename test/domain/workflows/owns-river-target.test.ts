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
let feedId: number;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  const river = riverServices(db);
  repo = river.repo;
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
  uid = user.id;
  const feed = (await repo.models.feeds.addFeed(
    uid,
    'https://r.test/rss',
    'R',
  ))!;
  feedId = feed.id;
});

describe('OwnsRiverTarget', () => {
  it('owns its own feed and not another person’s', async () => {
    const { ownsRiverTarget } = riverServices(db);
    expect(await ownsRiverTarget.run(uid, { kind: 'feed', id: feedId })).toBe(
      true,
    );
    expect(
      await ownsRiverTarget.run(uid + 1, { kind: 'feed', id: feedId }),
    ).toBe(false);
  });
});
