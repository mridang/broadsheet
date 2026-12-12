import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { storyIds } from '@/domain/render/layout';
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
  await repo.models.reading.writeEdition(sourceId, DAY, [item(1), item(2)]);
});

describe('IssueFor', () => {
  it('reads the stored issue when there is one', async () => {
    await repo.editions.saveIssue(uid, DAY, '{"groups":[]}', 'Kept.');
    expect(await paperServices(db, '').issueFor.run(uid, DAY)).toMatchObject({
      briefing: 'Kept.',
      layout: { groups: [] },
    });
  });

  it('lays the day out live when none was stored', async () => {
    const issue = await paperServices(db, '').issueFor.run(uid, DAY);
    expect(issue).toMatchObject({ briefing: null, created_at: null });
    expect(storyIds(issue.layout)).toHaveLength(2);
  });
});
