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
let paper: ReturnType<typeof paperServices>;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  paper = paperServices(db, '');
  repo = paper.repo;
  ({ uid, sourceId } = await seedReader(repo));
  await repo.models.reading.writeEdition(sourceId, DAY, [item(1), item(2)]);
});

describe('IssueArticles', () => {
  it('maps each story the layout prints to its article, by id', async () => {
    const layout = await paper.composeLayout.run(uid, DAY, uid);
    const articles = await paper.issueArticles.run(layout);
    expect(Array.from(articles.values(), (a) => a.title)).toEqual(
      expect.arrayContaining(['Story 1', 'Story 2']),
    );
    for (const [id, article] of articles) {
      expect(article.id).toBe(id);
    }
  });
});
