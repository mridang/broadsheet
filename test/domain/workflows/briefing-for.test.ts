import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { DEFAULT_PREFERENCES } from '@/domain/modules/preferences';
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
});

describe('BriefingFor', () => {
  it('leaves out stories the previous note covered', async () => {
    await repo.models.reading.writeEdition(sourceId, DAY, [
      item(1),
      item(2),
      item(3),
      item(4),
    ]);
    const paper = paperServices(db, 'Note.');
    const layout = await paper.composeLayout.run(uid, DAY, uid);
    const all = await repo.articles.sourceArticles(sourceId, DAY);
    const story4 = all.find((a) => a.title === 'Story 4')!;
    const before = await paper.briefingFor.run(
      uid,
      layout,
      DAY,
      DEFAULT_PREFERENCES,
    );
    expect(before.briefed.map((b) => b.id)).toContain(story4.id);
    const after = await paper.briefingFor.run(
      uid,
      layout,
      DAY,
      DEFAULT_PREFERENCES,
      JSON.stringify([{ id: story4.id, category: 'top_stories' }]),
    );
    expect(after.briefed.map((b) => b.id)).not.toContain(story4.id);
  });

  it('stores no stories when the model wrote no note', async () => {
    await repo.models.reading.writeEdition(sourceId, DAY, [
      item(1),
      item(2),
      item(3),
    ]);
    const paper = paperServices(db, '');
    const layout = await paper.composeLayout.run(uid, DAY, uid);
    const { briefed } = await paper.briefingFor.run(
      uid,
      layout,
      DAY,
      DEFAULT_PREFERENCES,
    );
    expect(briefed).toEqual([]);
  });

  it('asks the model nothing when the reader turned the note off', async () => {
    await repo.preferences.update(uid, { briefing_enabled: false });
    await repo.models.reading.writeEdition(sourceId, DAY, [
      item(1),
      item(2),
      item(3),
    ]);
    const paper = paperServices(db, 'Note.');
    const layout = await paper.composeLayout.run(uid, DAY, uid);
    const result = await paper.briefingFor.run(
      uid,
      layout,
      DAY,
      await repo.preferences.get(uid),
    );
    expect(paper.calls).toEqual([]);
    expect(result).toMatchObject({ briefing: null, briefed: [] });
  });
});
