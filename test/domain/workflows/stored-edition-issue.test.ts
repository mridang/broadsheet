import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { DAY, paperServices, seedReader } from '../../helpers/paper';
import type { Database } from '@/domain/db/client';

let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

describe('StoredEditionIssue', () => {
  it('is undefined for a day the edition has no issue', async () => {
    const { repo, storedEditionIssue } = paperServices(db, '');
    const { uid } = await seedReader(repo);
    const stored = await repo.editions.addCustomEdition(uid, {
      name: 'Weekend',
    });
    expect(await storedEditionIssue.run(stored.id, DAY)).toBeUndefined();
  });
});
