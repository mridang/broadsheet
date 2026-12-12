import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { DAY, paperServices, seedReader } from '../../helpers/paper';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';

let db: Database;
let repo: Data;
let uid: number;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  repo = paperServices(db, '').repo;
  ({ uid } = await seedReader(repo));
});

describe('StoredIssue', () => {
  it('is undefined for a day with no issue', async () => {
    expect(
      await paperServices(db, '').storedIssue.run(uid, DAY),
    ).toBeUndefined();
  });

  it('is undefined when the stored layout does not read', async () => {
    await repo.editions.saveIssue(uid, DAY, '{', null);
    expect(
      await paperServices(db, '').storedIssue.run(uid, DAY),
    ).toBeUndefined();
  });
});
