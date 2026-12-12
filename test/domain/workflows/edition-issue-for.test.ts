import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { storyIds } from '@/domain/render/layout';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { DAY, item, paperServices, seedReader } from '../../helpers/paper';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';
import type { CustomEdition } from '@/domain/modules/editions';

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

describe('EditionIssueFor', () => {
  it('lays a day out live when no issue of the edition was stored', async () => {
    const edition: CustomEdition = {
      id: 1,
      user_id: uid,
      name: 'Weekend',
      section_ids: [],
      query: 'story',
      tag: null,
      created_at: null,
    };
    const issue = await paperServices(db, '').editionIssueFor.run(edition, DAY);
    expect(issue.created_at).toBeNull();
    expect(storyIds(issue.layout)).toHaveLength(2);
  });
});
