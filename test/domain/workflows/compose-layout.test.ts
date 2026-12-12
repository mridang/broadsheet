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
let paper: ReturnType<typeof paperServices>;

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  paper = paperServices(db, '');
  repo = paper.repo;
  ({ uid, sourceId } = await seedReader(repo));
  await repo.models.reading.writeEdition(sourceId, DAY, [item(1), item(2)]);
});

describe('ComposeLayout copies from other days', () => {
  it('names a copy of a story from an earlier edition', async () => {
    const other = await repo.models.feeds.addFeed(
      uid,
      'https://y.test/rss',
      'Y',
    );
    await repo.models.reading.writeEdition(other!.source_id, '2026-10-31', [
      item(1, { url: 'https://y.test/1', source: 'Y' }),
    ]);
    const windowRows = await repo.models.feeds.windowArticles(
      '2026-10-31',
      DAY,
    );
    const ids = windowRows
      .filter((a) => a.title === 'Story 1')
      .map((a) => a.id);
    await repo.articles.writeWindowClusters('2026-10-31', DAY, [ids]);
    const layout = await paper.composeLayout.run(uid, DAY, uid);
    const story = layout.groups
      .flatMap((g) => g.desks.flatMap((d) => d.stories))
      .find((s) => (s.siblings ?? []).length);
    expect(story?.also).toEqual(['Y']);
  });
});

describe('ComposeLayout', () => {
  it('prints every copy of a clustered story when the reader turned clustering off', async () => {
    const other = await repo.models.feeds.addFeed(
      uid,
      'https://y.test/rss',
      'Y',
    );
    await repo.models.reading.writeEdition(other!.source_id, DAY, [
      item(1, { url: 'https://y.test/1' }),
    ]);
    const editionRows = await repo.models.feeds.editionArticles(DAY);
    const ids = editionRows
      .filter((a) => a.title === 'Story 1')
      .map((a) => a.id);
    await repo.articles.writeClusters(DAY, [ids]);
    expect(storyIds(await paper.composeLayout.run(uid, DAY, uid))).toHaveLength(
      2,
    );
    await repo.preferences.update(uid, { story_clustering: false });
    expect(storyIds(await paper.composeLayout.run(uid, DAY, uid))).toHaveLength(
      3,
    );
  });

  it('lays out the day’s stories of the person’s feeds', async () => {
    const layout = await paper.composeLayout.run(uid, DAY, uid);
    expect(storyIds(layout)).toHaveLength(2);
  });

  it('leaves out a muted feed', async () => {
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, { muted: true });
    const layout = await paper.composeLayout.run(uid, DAY);
    expect(layout.groups).toEqual([]);
  });

  it('leaves out a story the reader read in another edition', async () => {
    await repo.models.reading.writeEdition(sourceId, '2026-10-31', [item(1)]);
    const [old] = await repo.articles.sourceArticles(sourceId, '2026-10-31');
    await repo.models.reading.markRead(uid, old!.id);
    const layout = await paper.composeLayout.run(uid, DAY, uid);
    expect(storyIds(layout)).toHaveLength(1);
  });

  it('files a feed under its section', async () => {
    const section = await repo.subscriptions.addSection(uid, 'Tech');
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, {
      section_id: section.id,
    });
    const layout = await paper.composeLayout.run(uid, DAY);
    expect(layout.groups.map((g) => g.name)).toEqual(['Tech']);
  });

  it('heads a nested section with the sections it is in', async () => {
    const tech = await repo.subscriptions.addSection(uid, 'Tech');
    const ai = await repo.subscriptions.addSection(
      uid,
      'AI',
      undefined,
      tech.id,
    );
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, { section_id: ai.id });
    const layout = await paper.composeLayout.run(uid, DAY);
    expect(layout.groups.map((g) => g.name)).toEqual(['Tech · AI']);
  });

  it('leaves out, for the reader, stories older than a section marks read after', async () => {
    const section = await repo.subscriptions.addSection(uid, 'Tech');
    await repo.subscriptions.updateSection(uid, section.id, {
      auto_mark_read_days: 1,
    });
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, {
      section_id: section.id,
    });
    await repo.models.reading.writeEdition(sourceId, '2000-01-01', [item(3)]);
    expect(
      storyIds(await paper.composeLayout.run(uid, '2000-01-01', uid)),
    ).toEqual([]);
    expect(
      storyIds(await paper.composeLayout.run(uid, '2000-01-01')),
    ).toHaveLength(1);
  });

  it('lets a feed set to never mark read override its section', async () => {
    const section = await repo.subscriptions.addSection(uid, 'Tech');
    await repo.subscriptions.updateSection(uid, section.id, {
      auto_mark_read_days: 1,
    });
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, {
      section_id: section.id,
      auto_mark_read_days: 0,
    });
    await repo.models.reading.writeEdition(sourceId, '2000-01-01', [item(3)]);
    expect(
      storyIds(await paper.composeLayout.run(uid, '2000-01-01', uid)),
    ).toHaveLength(1);
  });

  it('prints a feed filed in two sections once, under its print section', async () => {
    const tech = await repo.subscriptions.addSection(uid, 'Tech');
    const news = await repo.subscriptions.addSection(uid, 'News');
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, {
      section_ids: [news.id, tech.id],
    });
    const layout = await paper.composeLayout.run(uid, DAY);
    expect(layout.groups.map((g) => g.name)).toEqual(['News']);
  });

  it('prints a feed again once its timed mute has run out', async () => {
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, {
      muted: true,
      muted_until: '2000-01-01 00:00:00',
    });
    expect(storyIds(await paper.composeLayout.run(uid, DAY))).toHaveLength(2);
  });
});

describe('ComposeLayout and the reader’s own auto-mark-read days', () => {
  const OLD = '2020-01-01';

  beforeEach(async () => {
    await repo.models.reading.writeEdition(sourceId, OLD, [item(9)]);
  });

  it('leaves out an edition older than the reader’s days', async () => {
    await repo.preferences.update(uid, { auto_mark_read_days: 7 });
    expect(storyIds(await paper.composeLayout.run(uid, OLD, uid))).toEqual([]);
  });

  it('lets a feed’s 0 keep every edition', async () => {
    await repo.preferences.update(uid, { auto_mark_read_days: 7 });
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, {
      auto_mark_read_days: 0,
    });
    expect(storyIds(await paper.composeLayout.run(uid, OLD, uid))).toHaveLength(
      1,
    );
  });

  it('keeps every edition with the reader’s days at 0', async () => {
    expect(storyIds(await paper.composeLayout.run(uid, OLD, uid))).toHaveLength(
      1,
    );
  });

  it('keeps every edition for a paper laid out with no reader', async () => {
    await repo.preferences.update(uid, { auto_mark_read_days: 7 });
    expect(storyIds(await paper.composeLayout.run(uid, OLD))).toHaveLength(1);
  });
});

describe('ComposeLayout and AI prompts', () => {
  it('prints a story a hide prompt matched last for the reader', async () => {
    const { classifier } = await repo.filters.addClassifier(uid, {
      kind: 'prompt',
      value: 'gossip',
      score: -1,
    });
    const [first] = await repo.articles.sourceArticles(sourceId, DAY);
    await repo.filters.savePromptScores(
      uid,
      classifier.id,
      new Map([[first!.id, true]]),
    );
    const ids = storyIds(await paper.composeLayout.run(uid, DAY, uid));
    expect(ids.at(-1)).toBe(first!.id);
  });
});

describe('ComposeLayout with a custom edition’s pick', () => {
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

  it('prints every feed when the edition has no rules', async () => {
    const pick = await paper.editionPick.run(edition(), DAY);
    const layout = await paper.composeLayout.run(uid, DAY, uid, pick);
    expect(storyIds(layout)).toHaveLength(2);
  });

  it('keeps only the stories matching its search', async () => {
    const layout = await paper.composeLayout.run(
      uid,
      DAY,
      uid,
      await paper.editionPick.run(edition({ query: 'story 2' }), DAY),
    );
    const ids = storyIds(layout);
    expect(ids).toHaveLength(1);
    const [found] = await repo.articles.articlesByIds(ids);
    expect(found?.title).toBe('Story 2');
  });

  it('keeps only the stories saved under its tag', async () => {
    const [first] = await repo.articles.sourceArticles(sourceId, DAY);
    await repo.models.reading.saveArticle(uid, first!.id, ['later']);
    const layout = await paper.composeLayout.run(
      uid,
      DAY,
      uid,
      await paper.editionPick.run(edition({ tag: 'later' }), DAY),
    );
    expect(storyIds(layout)).toEqual([first!.id]);
  });

  it('prints nothing from feeds outside its sections', async () => {
    const section = await repo.subscriptions.addSection(uid, 'Tech');
    const layout = await paper.composeLayout.run(
      uid,
      DAY,
      uid,
      await paper.editionPick.run(edition({ section_ids: [section.id] }), DAY),
    );
    expect(storyIds(layout)).toEqual([]);
  });

  it('prints the feeds of the sections nested in its sections', async () => {
    const tech = await repo.subscriptions.addSection(uid, 'Tech');
    const ai = await repo.subscriptions.addSection(
      uid,
      'AI',
      undefined,
      tech.id,
    );
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, { section_id: ai.id });
    const layout = await paper.composeLayout.run(
      uid,
      DAY,
      uid,
      await paper.editionPick.run(edition({ section_ids: [tech.id] }), DAY),
    );
    expect(storyIds(layout)).toHaveLength(2);
  });

  it('prints a feed filed in its section among others', async () => {
    const tech = await repo.subscriptions.addSection(uid, 'Tech');
    const news = await repo.subscriptions.addSection(uid, 'News');
    const [feed] = await repo.models.feeds.listFeeds(uid);
    await repo.models.feeds.updateFeed(uid, feed!.id, {
      section_ids: [news.id, tech.id],
    });
    const layout = await paper.composeLayout.run(
      uid,
      DAY,
      uid,
      await paper.editionPick.run(edition({ section_ids: [tech.id] }), DAY),
    );
    expect(storyIds(layout)).toHaveLength(2);
  });
});
