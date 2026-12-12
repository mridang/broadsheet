import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { DAY, item, paperServices, seedReader } from '../../helpers/paper';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';

let db: Database;
let repo: Data;
let uid: number;
let sourceId: number;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  repo = paperServices(db, '').repo;
  ({ uid, sourceId } = await seedReader(repo));
  await repo.models.reading.writeEdition(sourceId, DAY, [
    item(1),
    item(2),
    item(3),
  ]);
});

describe('PublishEditionIssue', () => {
  it('stores an issue with a note that reads back by edition', async () => {
    const stored = await repo.editions.addCustomEdition(uid, {
      name: 'Weekend',
    });
    const paper = paperServices(db, 'Note.');
    expect(await paper.publishEditionIssue.run(stored, DAY)).toBe(3);
    const issue = await paper.storedEditionIssue.run(stored.id, DAY);
    expect(issue?.briefing).toBe('Note.');
    expect(await paper.storedIssue.run(uid, DAY)).toBeUndefined();
  });
});
