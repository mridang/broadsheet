import { beforeEach, describe, expect, it } from '@jest/globals';
import { HeadingsRepository, HeadingsService } from '@/domain/modules/headings';

import { createDatabase } from '@/domain/db/client';
import { SourcesRepository, SourcesService } from '@/domain/modules/sources';
import {
  SubscriptionsRepository,
  SubscriptionsService,
} from '@/domain/modules/subscriptions';
import { FeedsReadModel, ImportFeeds } from '@/domain/workflows';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import insecure from '../../fixtures/insecure-urls.json';

let subscriptions: SubscriptionsService;
let headings: HeadingsService;
let feeds: FeedsReadModel;
let sources: SourcesService;
let importer: ImportFeeds;

beforeEach(() => {
  const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  subscriptions = new SubscriptionsService(new SubscriptionsRepository(db));
  headings = new HeadingsService(new HeadingsRepository(db));
  feeds = new FeedsReadModel(db);
  sources = new SourcesService(new SourcesRepository(db));
  importer = new ImportFeeds(subscriptions, feeds, headings);
});

describe('ImportFeeds', () => {
  it('follows new feeds, filing them under sections it creates or reuses', async () => {
    await headings.addSection(1, 'tech');
    const summary = await importer.run(1, [
      { url: 'https://a.test/1', title: 'One', sections: ['Tech'] },
      { url: 'https://a.test/2', sections: ['News'] },
      { url: 'https://a.test/3', sections: ['News'] },
    ]);
    expect(summary).toMatchObject({
      added: 3,
      skipped: 0,
      sections_added: 1,
      rejected: [],
    });
    const sectionsAfter = await headings.listSections(1);
    expect(sectionsAfter.map((s) => s.name)).toEqual(['tech', 'News']);
    const feedsAfter = await feeds.listFeeds(1);
    expect(feedsAfter.map((f) => f.section_id)).toEqual([1, 2, 2]);
  });

  it('skips feeds already followed and rejects invalid ones', async () => {
    await feeds.addFeed(1, 'https://a.test/1');
    const summary = await importer.run(1, [
      { url: 'https://a.test/1', sections: ['Ignored'] },
      { url: 'ftp://a.test/2' },
      { url: 'nonsense' },
    ]);
    expect(summary).toMatchObject({ added: 0, skipped: 1, sections_added: 0 });
    expect(summary.rejected.map((r) => r.url)).toEqual([
      'ftp://a.test/2',
      'nonsense',
    ]);
    expect(await headings.listSections(1)).toEqual([]);
  });
});

describe('ImportFeeds nesting, matching and names', () => {
  it('creates nested sections for nested folders, reusing those that exist', async () => {
    await importer.run(1, [
      { url: 'https://a.test/1', sections: ['A', 'B'] },
      { url: 'https://a.test/2', sections: ['a', 'B'] },
      { url: 'https://a.test/3', sections: ['A'] },
    ]);
    const sections = await headings.listSections(1);
    expect(sections.map((s) => [s.name, s.parent_id])).toEqual([
      ['A', null],
      ['B', sections[0]!.id],
    ]);
    const listed = await feeds.listFeeds(1);
    expect(listed.map((f) => f.section_id)).toEqual([
      sections[1]!.id,
      sections[1]!.id,
      sections[0]!.id,
    ]);
  });

  it('treats the same feed under another scheme, www or slash as already followed', async () => {
    await feeds.addFeed(1, 'https://www.a.test/feed/');
    const summary = await importer.run(1, [
      { url: insecure.httpFeedOtherScheme },
      { url: 'https://a.test/feed#top' },
    ]);
    expect(summary).toMatchObject({ added: 0, skipped: 2 });
  });

  it('treats a feed whose website the person already follows as followed', async () => {
    const feed = (await feeds.addFeed(1, 'https://a.test/feed'))!;
    await sources.recordDetails(
      feed.source_id,
      {
        title: 'A feed',
        site_url: 'https://a.test/',
        description: '',
        language: '',
        updated_at: '',
        icon: '',
      },
      [],
    );
    const summary = await importer.run(1, [
      { url: 'https://a.test/other.xml', site_url: insecure.httpSiteUrl },
    ]);
    expect(summary).toMatchObject({ added: 0, skipped: 1 });
  });

  it('keeps the name in the file as the person’s own when the feed is named otherwise', async () => {
    await feeds.addFeed(2, 'https://a.test/f', 'The Source Name');
    await importer.run(1, [{ url: 'https://a.test/f', title: 'My Name' }]);
    const [mine] = await feeds.listFeeds(1);
    const [theirs] = await feeds.listFeeds(2);
    expect(mine?.title).toBe('My Name');
    expect(theirs?.title).toBe('The Source Name');
  });
});

describe('ImportFeeds by name', () => {
  it('skips a feed that carries the name of one already followed, ignoring case', async () => {
    await feeds.addFeed(1, 'https://a.test/f', 'The Daily');
    const summary = await importer.run(1, [
      { url: 'https://b.test/other', title: ' the daily ' },
      { url: 'https://b.test/one', title: 'Same' },
      { url: 'https://c.test/two', title: 'SAME' },
    ]);
    expect(summary).toMatchObject({ added: 1, skipped: 2 });
  });
});

describe('ImportFeeds filing', () => {
  it('files a feed listed under two folders in both sections', async () => {
    const summary = await importer.run(1, [
      { url: 'https://a.test/1', sections: ['Tech'] },
      { url: 'https://a.test/1', sections: ['News'] },
      { url: 'https://a.test/1', sections: ['News'] },
    ]);
    expect(summary).toMatchObject({ added: 1, skipped: 0, sections_added: 2 });
    const [tech, news] = await headings.listSections(1);
    const [listed] = await feeds.listFeeds(1);
    expect(listed?.section_ids).toEqual([tech!.id, news!.id]);
    expect(summary.feeds[0]?.section_ids).toEqual([tech!.id, news!.id]);
  });
});
