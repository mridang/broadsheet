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
  // A note needs three stories.
  await repo.models.reading.writeEdition(sourceId, DAY, [
    item(1),
    item(2),
    item(3),
  ]);
});

describe('PublishIssue', () => {
  it('stores the layout, the note and the stories it covers', async () => {
    const paper = paperServices(db, 'Note.');
    expect(await paper.publishIssue.run(uid, DAY)).toBe(3);
    const issue = await paper.storedIssue.run(uid, DAY);
    expect(issue?.briefing).toBe('Note.');
    expect(storyIds(issue!.layout)).toHaveLength(3);
    expect(issue?.briefing_stories).toHaveLength(3);
    expect(issue?.briefing_stories[0]).toMatchObject({
      category: 'infrequent',
    });
  });

  it('judges the stories against the reader’s AI prompts first', async () => {
    const { classifier } = await repo.filters.addClassifier(uid, {
      kind: 'prompt',
      value: 'anything',
      score: 1,
    });
    const paper = paperServices(db, 'yes');
    await paper.publishIssue.run(uid, DAY);
    const matches = await paper.repo.filters.promptMatches(uid);
    expect(matches.size).toBe(3);
    expect([...matches.values()][0]?.has(classifier.id)).toBe(true);
  });

  it('replaces the day’s issue when run again', async () => {
    await paperServices(db, 'First.').publishIssue.run(uid, DAY);
    const second = paperServices(db, 'Second.');
    await second.publishIssue.run(uid, DAY);
    const issue = await second.storedIssue.run(uid, DAY);
    expect(issue?.briefing).toBe('Second.');
  });

  it('asks the model nothing when the reader turned the note off', async () => {
    await repo.preferences.update(uid, { briefing_enabled: false });
    const paper = paperServices(db, 'Note.');
    await paper.publishIssue.run(uid, DAY);
    expect(paper.calls).toEqual([]);
    expect(await paper.storedIssue.run(uid, DAY)).toMatchObject({
      briefing: null,
      briefing_stories: [],
    });
  });

  it('stores no note when too few stories qualify', async () => {
    await repo.models.reading.writeEdition(sourceId, DAY, [item(1), item(2)]);
    const paper = paperServices(db, 'Note.');
    await paper.publishIssue.run(uid, DAY);
    expect(paper.calls).toEqual([]);
    expect(await paper.storedIssue.run(uid, DAY)).toMatchObject({
      briefing: null,
    });
  });

  it('covers the reader’s chosen number of stories', async () => {
    await repo.models.reading.writeEdition(
      sourceId,
      DAY,
      Array.from({ length: 12 }, (_, index) => item(index + 1)),
    );
    // One source gives at most three, whatever the count.
    await repo.preferences.update(uid, { briefing_story_count: 10 });
    const paper = paperServices(db, 'Note.');
    await paper.publishIssue.run(uid, DAY);
    const issue = await paper.storedIssue.run(uid, DAY);
    expect(issue?.briefing_stories).toHaveLength(3);
  });
});
