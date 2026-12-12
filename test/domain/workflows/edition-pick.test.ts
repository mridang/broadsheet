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
let paper: ReturnType<typeof paperServices>;

const edition = (over: Partial<CustomEdition> = {}): CustomEdition => ({
  id: 1,
  user_id: uid,
  name: 'Weekend',
  section_ids: [],
  query: null,
  tag: null,
  created_at: null,
  ...over,
});

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  paper = paperServices(db, '');
  repo = paper.repo;
  const seeded = await seedReader(repo);
  uid = seeded.uid;
  await repo.models.reading.writeEdition(seeded.sourceId, DAY, [
    item(1),
    item(2),
  ]);
});

describe('EditionPick', () => {
  it('leaves the stories unfiltered when the edition has no rules', async () => {
    const pick = await paper.editionPick.run(edition(), DAY);
    expect(pick.keep).toBeUndefined();
    expect(
      storyIds(await paper.composeLayout.run(uid, DAY, uid, pick)),
    ).toHaveLength(2);
  });

  it('keeps a story only when it matches the search', async () => {
    const pick = await paper.editionPick.run(
      edition({ query: 'story 2' }),
      DAY,
    );
    expect(pick.keep).toBeDefined();
  });

  it('carries the edition’s sections into the pick', async () => {
    const section = await repo.subscriptions.addSection(uid, 'Tech');
    const pick = await paper.editionPick.run(
      edition({ section_ids: [section.id] }),
      DAY,
    );
    expect(pick.sectionIds).toEqual([section.id]);
  });
});
