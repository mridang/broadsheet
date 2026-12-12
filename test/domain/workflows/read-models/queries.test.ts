import { beforeEach, describe, expect, it } from '@jest/globals';
import { sql } from 'drizzle-orm';

import { SharesRepository, SharesService } from '@/domain/modules/shares';
import { SharedStoriesReadModel } from '@/domain/workflows/read-models/shares';
import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { ArchiveSearch, StoryBlocks } from '@/domain/modules/archive';
import {
  FETCH_HISTORY_LIMIT,
  MAX_BACKOFF_MINUTES,
} from '@/domain/modules/sources';
import { ConversationTitles } from '@/domain/modules/assistant';
import { ArticleSearch } from '@/domain/modules/articles';
import { FeedFiling, SectionTree } from '@/domain/modules/subscriptions';
import { IssueDates } from '@/domain/modules/editions';
import { StoryClock } from '@/domain/modules/reading';
import { StoryLength } from '@/domain/modules/briefing';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { expectIndexed, recordedDatabase } from '../../../helpers/db/plan';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { fixtureArticle } from '../../fixtures';
import type { Data } from '@/domain/services';
import type { Profile } from '@/domain/modules/identity';
import type { Section } from '@/domain/modules/subscriptions';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';

const archiveSearch = new ArchiveSearch();
const storyBlocks = new StoryBlocks();
const conversationTitles = new ConversationTitles();
const articleSearch = new ArticleSearch();
const feedFiling = new FeedFiling();
const sectionTree = new SectionTree();
const issueDates = new IssueDates();
const storyClock = new StoryClock();
const storyLength = new StoryLength();

const collator = new Intl.Collator();

const READS_THE_DUE_SOURCES_PATTERN = /SCAN sources/u;
const READS_THE_DUE_SOURCES_PATTERN_2 = /TEMP B-TREE/u;
const FINDS_THE_NOTIFYING_FEEDS_PATTERN = /SCAN feed_notifications/u;

// Thin adapters over the Repository handle, so each case reads as a one-liner.
const upsertUser = async (d: Database, p: Profile) =>
  dataServices(d).identity.upsertUser(p);
const getUser = async (d: Database, id: number) =>
  dataServices(d).identity.getUser(id);
const getSessionEpoch = async (d: Database, id: number) =>
  dataServices(d).identity.getSessionEpoch(id);
const bumpSessionEpoch = async (d: Database, id: number) =>
  dataServices(d).identity.bumpSessionEpoch(id);
const listFeeds = async (d: Database, userId: number) =>
  dataServices(d).models.feeds.listFeeds(userId);
const addFeed = async (
  d: Database,
  userId: number,
  url: string,
  title?: string,
) => dataServices(d).models.feeds.addFeed(userId, url, title);
const getFeedByUrl = async (d: Database, userId: number, url: string) =>
  dataServices(d).models.feeds.getFeedByUrl(userId, url);
const removeFeed = async (d: Database, userId: number, id: number) =>
  dataServices(d).subscriptions.removeFeed(userId, id);

/** A minimal scraped story numbered `n`. */
const storyNumbered = (n: number) => ({
  url: `https://x/${n}`,
  title: 'T',
  source: '',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: 0,
});

let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

describe('upsertUser', () => {
  it('creates a person with no name or picture when Google gave none', async () => {
    const user = await upsertUser(db, { sub: 'g1', email: 'a@b.com' });
    expect(user).toMatchObject({
      google_sub: 'g1',
      email: 'a@b.com',
      name: null,
      picture: null,
      session_epoch: 0,
    });
  });

  it('refreshes the profile of a returning person without touching their id or epoch', async () => {
    const first = await upsertUser(db, {
      sub: 'g1',
      email: 'a@b.com',
      name: 'A',
    });
    await bumpSessionEpoch(db, first.id);
    const again = await upsertUser(db, {
      sub: 'g1',
      email: 'c@d.com',
      name: 'C',
      picture: 'https://p/c',
    });
    expect(again).toMatchObject({
      id: first.id,
      email: 'c@d.com',
      name: 'C',
      picture: 'https://p/c',
      session_epoch: 1,
    });
  });
});

describe('getUser', () => {
  it('finds a person by id, or nothing', async () => {
    const { id } = await upsertUser(db, { sub: 'g1', email: 'a@b.com' });
    const getUserResult = await getUser(db, id);
    expect(getUserResult?.email).toBe('a@b.com');
    expect(await getUser(db, id + 1)).toBeUndefined();
  });
});

describe('getSessionEpoch and bumpSessionEpoch', () => {
  it('read the epoch and move only that person’s on by one', async () => {
    const a = await upsertUser(db, { sub: 'g1', email: 'a@b.com' });
    const b = await upsertUser(db, { sub: 'g2', email: 'c@d.com' });
    await bumpSessionEpoch(db, a.id);
    await bumpSessionEpoch(db, a.id);
    expect(await getSessionEpoch(db, a.id)).toBe(2);
    expect(await getSessionEpoch(db, b.id)).toBe(0);
  });

  it('say nothing for an account that is gone', async () => {
    expect(await getSessionEpoch(db, 99)).toBeUndefined();
  });
});

describe('getFeedByUrl and removeFeed', () => {
  it('finds a feed by address, for its owner only', async () => {
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    expect(await getFeedByUrl(db, 1, feed.url)).toMatchObject({ id: feed.id });
    expect(await getFeedByUrl(db, 2, feed.url)).toBeUndefined();
  });

  it('says whether there was a feed to remove, and removes only the caller’s', async () => {
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    expect(await removeFeed(db, 2, feed.id)).toBe(false);
    expect(await listFeeds(db, 1)).toHaveLength(1);
    const firstCall1 = await removeFeed(db, 1, feed.id);
    const secondCall1 = await removeFeed(db, 1, feed.id);
    expect(firstCall1).toBe(true);
    expect(secondCall1).toBe(false);
    expect(await listFeeds(db, 1)).toHaveLength(0);
  });
});

describe('addFeed', () => {
  it('shares one source between everyone who follows an address', async () => {
    const a = (await addFeed(db, 1, 'https://a.test/f', 'A'))!;
    const b = (await addFeed(db, 2, 'https://a.test/f'))!;
    expect(b.source_id).toBe(a.source_id);
    expect(b.id).not.toBe(a.id);
    expect(b.title).toBe('A');
    expect(await dataServices(db).models.feeds.allSources()).toHaveLength(1);
  });

  it('starts a feed unmuted and under no section', async () => {
    expect(await addFeed(db, 1, 'https://a.test/f')).toMatchObject({
      muted: false,
      section_id: null,
    });
  });
});

describe('updateFeed', () => {
  it('renames, mutes and files only the caller’s feed', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f', 'A'))!;
    const section = await repo.subscriptions.addSection(1, 'Tech');
    expect(
      await repo.models.feeds.updateFeed(1, feed.id, {
        title: 'Mine',
        muted: true,
        section_id: section.id,
      }),
    ).toMatchObject({ title: 'Mine', muted: true, section_id: section.id });
    expect(
      await repo.models.feeds.updateFeed(2, feed.id, { muted: false }),
    ).toBeUndefined();
    const getFeedResult = await repo.models.feeds.getFeed(1, feed.id);
    expect(getFeedResult?.muted).toBe(true);
  });

  it('goes back to the source’s own title when the title is cleared', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f', 'A'))!;
    await repo.models.feeds.updateFeed(1, feed.id, { title: 'Mine' });
    const updateFeedResult = await repo.models.feeds.updateFeed(1, feed.id, {
      title: null,
    });
    expect(updateFeedResult?.title).toBe('A');
  });
});

describe('sections', () => {
  it('adds sections after the others and lists them in order', async () => {
    const repo = dataServices(db);
    await repo.subscriptions.addSection(1, 'B', 5);
    await repo.subscriptions.addSection(1, 'A', 2);
    await repo.subscriptions.addSection(1, 'C');
    await repo.subscriptions.addSection(2, 'Other');
    const listSectionsResult = await repo.subscriptions.listSections(1);
    expect(listSectionsResult.map((s) => [s.name, s.position])).toEqual([
      ['A', 2],
      ['B', 5],
      ['C', 6],
    ]);
  });

  it('renames or moves only the caller’s section', async () => {
    const repo = dataServices(db);
    const s = await repo.subscriptions.addSection(1, 'A');
    expect(
      await repo.subscriptions.updateSection(1, s.id, {
        name: 'Z',
        position: 4,
      }),
    ).toMatchObject({
      name: 'Z',
      position: 4,
    });
    expect(
      await repo.subscriptions.updateSection(2, s.id, { name: 'Q' }),
    ).toBeUndefined();
  });

  it('removes a section, leaving its feeds under no section', async () => {
    const repo = dataServices(db);
    const s = await repo.subscriptions.addSection(1, 'A');
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.feeds.updateFeed(1, feed.id, { section_id: s.id });
    expect(await repo.models.feeds.removeSection(2, s.id)).toBe(false);
    const firstCall2 = await repo.models.feeds.removeSection(1, s.id);
    const secondCall2 = await repo.models.feeds.removeSection(1, s.id);
    expect(firstCall2).toBe(true);
    expect(secondCall2).toBe(false);
    const getFeedResult2 = await repo.models.feeds.getFeed(1, feed.id);
    expect(getFeedResult2?.section_id).toBeNull();
  });
});

describe('recordFetch', () => {
  it('counts failures in a row and clears them on success', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(source_id, 'down');
    await repo.sources.recordFetch(source_id, 'down');
    const allSourcesResult = await repo.models.feeds.allSources();
    expect(allSourcesResult[0]).toMatchObject({
      last_error: 'down',
      fail_count: 2,
      last_fetched_at: null,
    });
    await repo.sources.recordFetch(source_id);
    const [source] = await repo.models.feeds.allSources();
    expect(source).toMatchObject({ last_error: null, fail_count: 0 });
    expect(source?.last_fetched_at).toEqual(expect.any(String));
  });

  /** Minutes from now until the source may be fetched again. */
  const minutesAway = async (repo: Data) => {
    const allSourcesResult2 = await repo.models.feeds.allSources();
    const next = allSourcesResult2[0]!.next_fetch_at!;
    return (Date.parse(`${next.replace(' ', 'T')}Z`) - Date.now()) / 60_000;
  };

  it('backs a failing source off a day for each failure before, up to a week', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(source_id, 'down');
    expect(await minutesAway(repo)).toBeLessThan(1);
    await repo.sources.recordFetch(source_id, 'down');
    expect(Math.round(await minutesAway(repo))).toBe(1440);
    for (let index = 0; index < 10; index++) {
      await repo.sources.recordFetch(source_id, 'down');
    }
    expect(Math.round(await minutesAway(repo))).toBe(MAX_BACKOFF_MINUTES);
  });

  it('waits as long as the server asked when that is longer', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(source_id, {
      error: 'busy',
      retryAfter: 120,
    });
    expect(Math.round(await minutesAway(repo))).toBe(120);
  });

  it('schedules a success the given minutes ahead', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(source_id, { nextFetch: 45 });
    expect(Math.round(await minutesAway(repo))).toBe(45);
  });

  it('keeps the validators of a success and clears the backoff', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(source_id, 'down');
    await repo.sources.recordFetch(source_id, {
      etag: '"x"',
      lastModified: 'then',
    });
    const allSourcesResult3 = await repo.models.feeds.allSources();
    expect(allSourcesResult3[0]).toMatchObject({
      etag: '"x"',
      last_modified: 'then',
      next_fetch_at: null,
    });
  });
});

describe('dueSources', () => {
  it('leaves out a source backed off past the next hour', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(source_id, 'down');
    expect(await repo.models.feeds.dueSources()).toHaveLength(1);
    await repo.sources.recordFetch(source_id, 'down');
    expect(await repo.models.feeds.dueSources()).toEqual([]);
  });

  it('leaves out a source nobody follows', async () => {
    await db.run(sql`INSERT INTO sources (url) VALUES ('https://lone.test/f')`);
    expect(await dataServices(db).models.feeds.dueSources()).toEqual([]);
  });

  it('reads the due sources through the next_fetch_at index, not a scan', async () => {
    const recorded = recordedDatabase();
    await dataServices(recorded.db).models.feeds.dueSources();
    const plan = recorded.planOf('"sources"');
    expect(plan).toContain('idx_sources_next_fetch');
    expect(plan).not.toMatch(READS_THE_DUE_SOURCES_PATTERN);
    expect(plan).not.toMatch(READS_THE_DUE_SOURCES_PATTERN_2);
  });
});

describe('moveSource', () => {
  it('moves a source to its new address and forgets its validators', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(source_id, { etag: '"x"' });
    expect(
      await repo.models.feeds.moveSource(source_id, 'https://b.test/f'),
    ).toBe(source_id);
    const allSourcesResult4 = await repo.models.feeds.allSources();
    expect(allSourcesResult4[0]).toMatchObject({
      url: 'https://b.test/f',
      etag: null,
    });
  });

  it('merges into the source that already has the address', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await addFeed(db, 2, 'https://a.test/f');
    const other = (await addFeed(db, 2, 'https://b.test/f'))!.source_id;
    expect(
      await repo.models.feeds.moveSource(source_id, 'https://b.test/f'),
    ).toBe(other);
    const listFeedsResult = await listFeeds(db, 1);
    expect(listFeedsResult.map((f) => f.url)).toEqual(['https://b.test/f']);
    const listFeedsResult2 = await listFeeds(db, 2);
    expect(listFeedsResult2.map((f) => f.url)).toEqual(['https://b.test/f']);
    const allSourcesResult5 = await repo.models.feeds.allSources();
    expect(allSourcesResult5.map((s) => s.id)).toEqual([other]);
  });
});

describe('sourceActivity', () => {
  it('finds the notifying feeds of a source through the subscription index, not a scan', async () => {
    const recorded = recordedDatabase();
    await dataServices(recorded.db).models.reading.sourceActivity(1);
    const plan = recorded.planOf('"feed_notifications"');
    expect(plan).toContain('idx_feed_notifications_subscription');
    expect(plan).not.toMatch(FINDS_THE_NOTIFYING_FEEDS_PATTERN);
  });

  it('counts the last month’s distinct stories and the followers', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await addFeed(db, 2, 'https://a.test/f');
    const recent = new Date(Date.now() - 86_400_000).toISOString();
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', published_at: recent }),
      story({ url: 'https://x/2', published_at: '2020-01-01T00:00:00Z' }),
    ]);
    await repo.models.reading.writeEdition(source_id, '2026-10-02', [
      story({ url: 'https://x/1', published_at: recent }),
    ]);
    expect(await repo.models.reading.sourceActivity(source_id)).toEqual({
      storiesLastMonth: 1,
      subscribers: 2,
      monthsSinceLastStory: 0,
      notified: false,
    });
  });

  it('says when anyone is notified of the source’s stories', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await db.run(
      sql`INSERT INTO feed_notifications (user_id, subscription_id) VALUES (1, ${feed.id})`,
    );
    const sourceActivityResult = await repo.models.reading.sourceActivity(
      feed.source_id,
    );
    expect(sourceActivityResult.notified).toBe(true);
  });

  it('treats a source with no stories as quiet for a year', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    const sourceActivityResult2 =
      await repo.models.reading.sourceActivity(source_id);
    expect(sourceActivityResult2.monthsSinceLastStory).toBe(12);
  });
});

describe('saved searches', () => {
  it('keep a search once per feed, newest first, for their owner only', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    const a = await repo.filters.addSearch(1, 'rust', null);
    const b = await repo.filters.addSearch(1, 'rust', feed.id);
    expect(a.created && b.created).toBe(true);
    expect(await repo.filters.addSearch(1, 'rust', null)).toEqual({
      search: a.search,
      created: false,
    });
    const listSearchesResult = await repo.filters.listSearches(1);
    expect(listSearchesResult.map((s) => s.id)).toEqual([
      b.search.id,
      a.search.id,
    ]);
    expect(await repo.filters.listSearches(2)).toEqual([]);
    expect(await repo.filters.getSearch(2, a.search.id)).toBeUndefined();
    expect(await repo.filters.removeSearch(2, a.search.id)).toBe(false);
    const firstCall3 = await repo.filters.removeSearch(1, a.search.id);
    const secondCall3 = await repo.filters.removeSearch(1, a.search.id);
    expect(firstCall3).toBe(true);
    expect(secondCall3).toBe(false);
  });
});

describe('allSources', () => {
  it('leaves out a source nobody follows any more', async () => {
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await removeFeed(db, 1, feed.id);
    expect(await dataServices(db).models.feeds.allSources()).toEqual([]);
  });
});

describe('writeEdition, sourceArticles and listEditions', () => {
  it('keeps the stories a write without pruning does not list', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/1' }),
    ]);
    await repo.models.reading.writeEdition(
      source_id,
      '2026-10-20',
      [story({ url: 'https://x/2' })],
      false,
    );
    const sourceArticlesResult = await repo.articles.sourceArticles(
      source_id,
      '2026-10-20',
    );
    expect(sourceArticlesResult.map((a) => a.url)).toEqual(
      expect.arrayContaining(['https://x/1', 'https://x/2']),
    );
  });

  it('stores a source’s stories once and shows them to every follower', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await addFeed(db, 2, 'https://a.test/f');
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      {
        url: 'https://x/1',
        title: 'One',
        source: '',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      },
    ]);
    expect(
      await repo.articles.sourceArticles(source_id, '2026-10-20'),
    ).toHaveLength(1);
    expect(await repo.models.feeds.listEditions(1)).toEqual(['2026-10-20']);
    expect(await repo.models.feeds.listEditions(2)).toEqual(['2026-10-20']);
    expect(await repo.articles.editionsForSource(source_id)).toEqual([
      '2026-10-20',
    ]);
  });

  it('keeps where each story is discussed', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/1', comments_url: 'https://hn/item?id=1' }),
      story({ url: 'https://x/2' }),
    ]);
    const rows = await repo.articles.sourceArticles(source_id, '2026-10-20');
    expect(
      rows
        .map((r) => r.comments_url)
        .toSorted((a, b) => collator.compare(String(a), String(b))),
    ).toEqual(['https://hn/item?id=1', null]);
  });
});

/** A scraped story with only what a case cares about filled in. */
const story = (over: Partial<ScrapedItem>): ScrapedItem => ({
  url: 'https://x/1',
  title: 'Untitled',
  source: '',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: 0,
  ...over,
});

describe('ftsQuery', () => {
  it('quotes every word so FTS5 syntax is matched as text', () => {
    expect(articleSearch.ftsQuery('  rust  "async" OR -x ')).toBe(
      '"rust" """async""" "OR" "-x"',
    );
    expect(articleSearch.ftsQuery(' '.repeat(3))).toBe('');
  });

  it('limits author: and tag: terms to their column', () => {
    expect(
      articleSearch.ftsQuery('rust author:"Ada Lovelace" tag:news tags:x"y'),
    ).toBe('"rust" author : "Ada Lovelace" tags : "news" tags : "x""y"');
  });
});

describe('searchTerms', () => {
  it('reads author: and tag: terms out of the words', () => {
    expect(
      articleSearch.terms('Author:ada  rust TAG:"big news" author:"" go'),
    ).toEqual({ words: ['rust', 'go'], authors: ['ada'], tags: ['big news'] });
  });
});

// eslint-disable-next-line sonarjs/max-lines-per-function -- the describe groups one search scenario family; splitting it is a large rewrite
describe('searchArticles and getArticle', () => {
  it('search by author and tag, as NewsBlur does', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', author: 'Ada Lovelace', tags: ['Science'] }),
      story({ url: 'https://x/2', title: 'Ada on engines', tags: ['History'] }),
    ]);
    const urls = async (q: string) => {
      const articles = await repo.models.feeds.searchArticles(1, {
        q,
        limit: 10,
      });
      return articles.map((a) => a.url);
    };
    expect(await urls('author:"ada lovelace"')).toEqual(['https://x/1']);
    expect(await urls('author:ada')).toEqual(['https://x/1']);
    expect(await urls('tag:history')).toEqual(['https://x/2']);
    expect(await urls('science')).toEqual(['https://x/1']);
    expect(await urls('ada')).toEqual(['https://x/2', 'https://x/1']);
  });

  it('list one feed, newest copy of each story only', async () => {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/f'))!;
    const b = (await addFeed(db, 1, 'https://b.test/f'))!;
    await repo.models.reading.writeEdition(a.source_id, '2026-10-01', [
      story({ url: 'https://x/1' }),
    ]);
    await repo.models.reading.writeEdition(a.source_id, '2026-10-02', [
      story({ url: 'https://x/1' }),
      story({ url: 'https://x/2' }),
    ]);
    await repo.models.reading.writeEdition(b.source_id, '2026-10-02', [
      story({ url: 'https://y/1' }),
    ]);
    const listed = await repo.models.feeds.searchArticles(1, {
      feed: a.id,
      limit: 10,
    });
    expect(listed.map((x) => [x.url, x.edition])).toEqual([
      ['https://x/2', '2026-10-02'],
      ['https://x/1', '2026-10-02'],
    ]);
  });

  it('list one feed by publish date, paging with the last id shown', async () => {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(a.source_id, '2026-10-01', [
      story({ url: 'https://x/new', published_at: '2026-10-20T17:53:06.000Z' }),
      story({ url: 'https://x/old', published_at: '2025-08-01T10:00:00.000Z' }),
      story({ url: 'https://x/mid', published_at: '2026-04-21T18:24:17.000Z' }),
      story({ url: 'https://x/none' }),
    ]);
    const urls = (rows: { url: string }[]) => rows.map((r) => r.url);
    const first = await repo.models.feeds.searchArticles(1, {
      feed: a.id,
      byDate: true,
      limit: 2,
    });
    expect(urls(first)).toEqual([
      'https://x/none',
      'https://x/new',
      'https://x/mid',
    ]);
    const next = await repo.models.feeds.searchArticles(1, {
      feed: a.id,
      byDate: true,
      before: first[1]!.id,
      limit: 2,
    });
    expect(urls(next)).toEqual(['https://x/mid', 'https://x/old']);
    const stored = await repo.models.feeds.searchArticles(1, {
      feed: a.id,
      limit: 10,
    });
    expect(urls(stored)[0]).toBe('https://x/none');
  });

  it('list nothing for a feed someone else follows', async () => {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(a.source_id, '2026-10-01', [
      story({}),
    ]);
    expect(
      await repo.models.feeds.searchArticles(2, { feed: a.id, limit: 10 }),
    ).toEqual([]);
  });

  it('search the title, summary and body text of every edition', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', title: 'Rust in the kernel' }),
    ]);
    await repo.models.reading.writeEdition(source_id, '2026-10-02', [
      story({ url: 'https://x/2', summary: 'Why rust compiles slowly' }),
      story({ url: 'https://x/3', body_text: 'A long piece on Rust.' }),
      story({ url: 'https://x/4', title: 'Go generics' }),
    ]);
    const found = await repo.models.feeds.searchArticles(1, {
      q: 'rust',
      limit: 10,
    });
    expect(found.map((a) => a.url)).toEqual([
      'https://x/3',
      'https://x/2',
      'https://x/1',
    ]);
    expect(found[0]).not.toHaveProperty('body_text');
  });

  it('need every word, and list everything without any', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', title: 'Rust kernel' }),
      story({ url: 'https://x/2', title: 'Rust compiler' }),
    ]);
    const searchArticlesResult = await repo.models.feeds.searchArticles(1, {
      q: 'rust kernel',
      limit: 10,
    });
    expect(searchArticlesResult.map((a) => a.url)).toEqual(['https://x/1']);
    expect(
      await repo.models.feeds.searchArticles(1, { limit: 10 }),
    ).toHaveLength(2);
  });

  it('list oldest first when asked, paging forwards', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(
      source_id,
      '2026-10-01',
      [1, 2, 3].map((n) => story({ url: `https://x/${n}` })),
    );
    const first = await repo.models.feeds.searchArticles(1, {
      limit: 2,
      oldest: true,
    });
    expect(first.map((a) => a.url)).toEqual([
      'https://x/1',
      'https://x/2',
      'https://x/3',
    ]);
    const rest = await repo.models.feeds.searchArticles(1, {
      limit: 2,
      oldest: true,
      before: first[1]!.id,
    });
    expect(rest.map((a) => a.url)).toEqual(['https://x/3']);
  });

  it('page by id, asking for one more than the limit', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(
      source_id,
      '2026-10-01',
      [1, 2, 3].map((n) => story({ url: `https://x/${n}` })),
    );
    const first = await repo.models.feeds.searchArticles(1, { limit: 2 });
    expect(first).toHaveLength(3);
    const rest = await repo.models.feeds.searchArticles(1, {
      limit: 2,
      before: first[1]!.id,
    });
    expect(rest.map((a) => a.id)).toEqual([first[2]!.id]);
  });

  it('show only articles from sources the person follows', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ title: 'Rust', body_text: 'The text.' }),
    ]);
    const [article] = await repo.models.feeds.searchArticles(1, {
      q: 'rust',
      limit: 10,
    });
    expect(
      await repo.models.feeds.searchArticles(2, { q: 'rust', limit: 10 }),
    ).toEqual([]);
    const getArticleResult = await repo.models.feeds.getArticle(1, article!.id);
    expect(getArticleResult?.body_text).toBe('The text.');
    expect(await repo.models.feeds.getArticle(2, article!.id)).toBeUndefined();
  });

  it('keep ids and fetched text when an edition is written again', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', title: 'Rust', body_text: 'The text.' }),
      story({ url: 'https://x/2', title: 'Gone' }),
    ]);
    const [before] = await repo.models.feeds.searchArticles(1, {
      q: 'rust',
      limit: 10,
    });
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', title: 'Rust again' }),
    ]);
    const after = await repo.models.feeds.getArticle(1, before!.id);
    expect(after).toMatchObject({
      title: 'Rust again',
      body_text: 'The text.',
    });
    expect(
      await repo.models.feeds.searchArticles(1, { limit: 10 }),
    ).toHaveLength(1);
    expect(
      await repo.models.feeds.searchArticles(1, { q: 'gone', limit: 10 }),
    ).toEqual([]);
  });

  it('keep the summary a story first had once a fetch changes it', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    const write = async (summary: string) =>
      repo.models.reading.writeEdition(source_id, '2026-10-01', [
        story({ summary }),
      ]);
    await write('First');
    await write('First');
    const [same] = await repo.models.feeds.searchArticles(1, { limit: 1 });
    const getArticleResult2 = await repo.models.feeds.getArticle(1, same!.id);
    expect(getArticleResult2?.original_summary).toBeNull();
    await write('Second');
    await write('Third');
    expect(await repo.models.feeds.getArticle(1, same!.id)).toMatchObject({
      summary: 'Third',
      original_summary: 'First',
    });
  });

  it('keep the row of a story whose address changed under the same id', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/old', guid: 'g1' }),
    ]);
    const [before] = await repo.models.feeds.searchArticles(1, { limit: 1 });
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/new', guid: 'g1' }),
    ]);
    const after = await repo.models.feeds.searchArticles(1, { limit: 10 });
    expect(after.map((a) => [a.id, a.url])).toEqual([
      [before!.id, 'https://x/new'],
    ]);
  });

  it('find similar stories by title words, never the same address', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', title: 'Rust compiler gets faster builds' }),
      story({ url: 'https://x/2', title: 'Faster Rust compiler builds land' }),
      story({ url: 'https://x/3', title: 'Gardening in winter' }),
    ]);
    await repo.models.reading.writeEdition(source_id, '2026-10-02', [
      story({ url: 'https://x/1', title: 'Rust compiler gets faster builds' }),
    ]);
    const [article] = await repo.models.feeds.searchArticles(1, {
      q: 'gets',
      limit: 1,
    });
    const similar = await repo.models.feeds.similarArticles(1, article!, 10);
    expect(similar.map((a) => a.url)).toEqual(['https://x/2']);
    expect(await repo.models.feeds.similarArticles(2, article!, 10)).toEqual(
      [],
    );
    expect(
      await repo.models.feeds.similarArticles(
        1,
        { ...article!, title: 'a an' },
        10,
      ),
    ).toEqual([]);
  });

  it('forget the old text when an edition is written again', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ title: 'Rust' }),
    ]);
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ title: 'Go' }),
    ]);
    expect(
      await repo.models.feeds.searchArticles(1, { q: 'rust', limit: 10 }),
    ).toEqual([]);
    expect(
      await repo.models.feeds.searchArticles(1, { q: 'go', limit: 10 }),
    ).toHaveLength(1);
  });
});

/** Person 1 follows a source with one story on 2026-10-20; its article id. */
async function oneStory(): Promise<{ source_id: number; id: number }> {
  const repo = dataServices(db);
  const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
  await repo.models.reading.writeEdition(source_id, '2026-10-20', [
    story({ url: 'https://x/1' }),
  ]);
  const [a] = await repo.articles.sourceArticles(source_id, '2026-10-20');
  return { source_id, id: a!.id };
}

describe('classifiers', () => {
  it('adds a classifier and lists it for its owner only', async () => {
    const repo = dataServices(db);
    const { created } = await repo.filters.addClassifier(1, {
      kind: 'source',
      value: 'a.test',
      score: 1,
    });
    expect(created).toBe(true);
    expect(await repo.filters.listClassifiers(1)).toMatchObject([
      { kind: 'source', value: 'a.test', score: 1 },
    ]);
    expect(await repo.filters.listClassifiers(2)).toEqual([]);
  });

  it('replaces the score of a classifier for the same kind and value', async () => {
    const repo = dataServices(db);
    const input = { kind: 'title', value: 'rust', score: 1 };
    const first = await repo.filters.addClassifier(1, input);
    const again = await repo.filters.addClassifier(1, { ...input, score: -1 });
    expect(again).toMatchObject({
      created: false,
      classifier: { id: first.classifier.id, score: -1 },
    });
  });

  it('removes only the owner’s classifier', async () => {
    const repo = dataServices(db);
    const { classifier } = await repo.filters.addClassifier(1, {
      kind: 'tag',
      value: 'x',
      score: 1,
    });
    expect(await repo.filters.removeClassifier(2, classifier.id)).toBe(false);
    expect(await repo.filters.removeClassifier(1, classifier.id)).toBe(true);
    expect(await repo.filters.listClassifiers(1)).toEqual([]);
  });
});

describe('saves', () => {
  it('saves a story with tags and replaces them on a second save', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    expect(await repo.models.reading.saveArticle(1, id, ['a'])).toMatchObject({
      created: true,
      story: { tags: ['a'] },
    });
    expect(await repo.models.reading.saveArticle(1, id, ['b'])).toMatchObject({
      created: false,
      story: { tags: ['b'] },
    });
  });

  it('refuses to save an article that does not exist', async () => {
    expect(
      await dataServices(db).models.reading.saveArticle(1, 999, []),
    ).toBeUndefined();
  });

  it('lists only the saves carrying a tag when asked', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    await repo.models.reading.saveArticle(1, id, ['keep']);
    expect(await repo.models.reading.listSaves(1, 'keep')).toHaveLength(1);
    expect(await repo.models.reading.listSaves(1, 'other')).toEqual([]);
    expect(await repo.models.reading.listSaves(2)).toEqual([]);
  });

  it("searches saves, a tag: term matching the person's own tags too", async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-01', [
      story({ url: 'https://x/1', author: 'Ada', tags: ['Science'] }),
      story({ url: 'https://x/2', title: 'Engines' }),
    ]);
    const sourceArticlesResult2 = await repo.articles.sourceArticles(
      source_id,
      '2026-10-01',
    );
    const ids = new Map(sourceArticlesResult2.map((a) => [a.url, a.id]));
    await repo.models.reading.saveArticle(1, ids.get('https://x/1')!, []);
    await repo.models.reading.saveArticle(1, ids.get('https://x/2')!, [
      'Later',
    ]);
    const urls = async (q: string) => {
      const saves = await repo.models.reading.listSaves(
        1,
        undefined,
        undefined,
        q,
      );
      return saves.map((s) => s.article.url);
    };
    expect(await urls('author:ada')).toEqual(['https://x/1']);
    expect(await urls('tag:science')).toEqual(['https://x/1']);
    expect(await urls('tag:later')).toEqual(['https://x/2']);
    expect(await urls('engines')).toEqual(['https://x/2']);
    expect(await urls('engines tag:science')).toEqual([]);
  });

  it('unsaves a story once', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    await repo.models.reading.saveArticle(1, id, []);
    const firstCall4 = await repo.reading.unsaveArticle(1, id);
    const secondCall4 = await repo.reading.unsaveArticle(1, id);
    expect(firstCall4).toBe(true);
    expect(secondCall4).toBe(false);
  });

  it('keeps a saved story when its edition is written again', async () => {
    const repo = dataServices(db);
    const { source_id, id } = await oneStory();
    await repo.models.reading.saveArticle(1, id, []);
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/2' }),
    ]);
    const sourceArticlesResult3 = await repo.articles.sourceArticles(
      source_id,
      '2026-10-20',
    );
    expect(sourceArticlesResult3.map((a) => a.id)).toContain(id);
    expect(await repo.models.reading.listSaves(1)).toHaveLength(1);
  });

  it('drops an unsaved story when its edition is written again', async () => {
    const repo = dataServices(db);
    const { source_id, id } = await oneStory();
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/2' }),
    ]);
    const sourceArticlesResult4 = await repo.articles.sourceArticles(
      source_id,
      '2026-10-20',
    );
    expect(sourceArticlesResult4.map((a) => a.id)).not.toContain(id);
  });
});

describe('reads', () => {
  it('keeps a read story when its edition is written again', async () => {
    const repo = dataServices(db);
    const { source_id, id } = await oneStory();
    await repo.models.reading.markRead(1, id);
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/1' }),
    ]);
    const readStateResult = await repo.models.reading.readState(1);
    expect([...readStateResult.ids]).toEqual([id]);
  });

  it('notes a read once and reports its id and address', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    const firstCall5 = await repo.models.reading.markRead(1, id);
    const secondCall5 = await repo.models.reading.markRead(1, id);
    expect(firstCall5).toBe(true);
    expect(secondCall5).toBe(false);
    const state = await repo.models.reading.readState(1);
    expect([...state.ids]).toEqual([id]);
    expect([...state.urls]).toEqual(['https://x/1']);
    const readStateResult2 = await repo.models.reading.readState(2);
    expect(readStateResult2.ids.size).toBe(0);
  });

  it('refuses to note an article that does not exist', async () => {
    expect(
      await dataServices(db).models.reading.markRead(1, 999),
    ).toBeUndefined();
  });

  it('marks many stories read, leaving out ones that are not articles', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    expect(
      await repo.models.reading.markAllRead(1, { articleIds: [id, id, 999] }),
    ).toEqual([id]);
    const readStateResult3 = await repo.models.reading.readState(1);
    expect([...readStateResult3.ids]).toEqual([id]);
  });

  it('marks a read story unread again, only for that person', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    await repo.models.reading.markRead(1, id);
    expect(await repo.reading.markUnread(2, id)).toBe(false);
    const firstCall6 = await repo.reading.markUnread(1, id);
    const secondCall6 = await repo.reading.markUnread(1, id);
    expect(firstCall6).toBe(true);
    expect(secondCall6).toBe(false);
    const readStateResult4 = await repo.models.reading.readState(1);
    expect(readStateResult4.ids.size).toBe(0);
  });
});

describe('feedStatistics', () => {
  it('reports fetch health and stories per day, newest first', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-19', [
      storyNumbered(1),
    ]);
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-20', [
      storyNumbered(2),
      storyNumbered(3),
    ]);
    await repo.sources.recordFetch(feed.source_id, 'boom');
    expect(await repo.models.feeds.feedStatistics(1, feed.id)).toMatchObject({
      last_fetched_at: null,
      last_error: 'boom',
      fail_count: 1,
      stories_per_day: [
        { date: '2026-10-20', count: 2 },
        { date: '2026-10-19', count: 1 },
      ],
    });
    const feedStatisticsResult = await repo.models.feeds.feedStatistics(
      1,
      feed.id,
      1,
    );
    expect(feedStatisticsResult?.stories_per_day).toHaveLength(1);
  });

  it('is undefined for a feed that is not theirs', async () => {
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    expect(
      await dataServices(db).models.feeds.feedStatistics(2, feed.id),
    ).toBeUndefined();
  });

  it('counts stories by month, weekday and hour, and the readers', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await addFeed(db, 2, 'https://a.test/f');
    await repo.models.feeds.updateFeed(
      2,
      (await repo.models.feeds.getFeedByUrl(2, 'https://a.test/f'))!.id,
      { muted: true },
    );
    const at = (n: number, publishedAt: string) => ({
      ...storyNumbered(n),
      published_at: publishedAt,
    });
    await repo.models.reading.writeEdition(feed.source_id, '2026-09-14', [
      at(1, '2026-09-14T08:30:00Z'),
    ]);
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-19', [
      at(2, '2026-10-19T08:00:00Z'),
      at(3, '2026-10-19T21:00:00Z'),
    ]);
    const stats = await repo.models.feeds.feedStatistics(1, feed.id);
    expect(stats).toMatchObject({
      story_count: 3,
      subscribers: 2,
      active_subscribers: 1,
      stories_per_month: [
        { month: '2026-10', count: 2 },
        { month: '2026-09', count: 1 },
      ],
      average_stories_per_month: 1.5,
      stories_per_weekday: { '1': 3 },
      stories_per_hour: { '08': 2, '21': 1 },
    });
  });

  it('remembers the latest fetches, newest first, and forgets the oldest', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    for (let n = 0; n < FETCH_HISTORY_LIMIT + 3; n += 1) {
      await repo.sources.recordFetch(
        feed.source_id,
        n % 2 ? `bad ${n}` : undefined,
      );
    }
    const history = (await repo.models.feeds.feedStatistics(1, feed.id))!
      .fetch_history;
    expect(history).toHaveLength(FETCH_HISTORY_LIMIT);
    expect(history[0]).toMatchObject({
      ok: false,
      message: `bad ${FETCH_HISTORY_LIMIT + 2}`,
    });
    expect(history[1]).toMatchObject({ ok: true, message: null });
  });

  it('reports the update interval a feed asks for', async () => {
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    expect(
      (await dataServices(db).models.feeds.feedStatistics(1, feed.id))!
        .update_minutes,
    ).toBeNull();
  });
});

describe('feedStatistics fetch timing and archive', () => {
  it('reports when a failing feed is next fetched and how many stories keep their text', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    expect(
      (await repo.models.feeds.feedStatistics(1, feed.id))!.next_fetch_at,
    ).toBeNull();
    await repo.sources.recordFetch(feed.source_id, {
      error: 'boom',
      durationMs: 120,
    });
    const stats = (await repo.models.feeds.feedStatistics(1, feed.id))!;
    expect(stats.next_fetch_at).not.toBeNull();
    expect(stats.fetch_history[0]).toMatchObject({
      ok: false,
      duration_ms: 120,
    });
    expect(stats.archive_count).toBe(0);
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-20', [
      {
        url: 'https://x/1',
        title: 'T',
        source: '',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
        body_text: 'Full text.',
      },
    ]);
    expect(
      (await repo.models.feeds.feedStatistics(1, feed.id))!.archive_count,
    ).toBe(1);
  });
});

describe('clearFailures', () => {
  it('forgets the failures but keeps the history', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.sources.recordFetch(feed.source_id, 'boom');
    await repo.sources.clearFailures(feed.source_id);
    expect(await repo.models.feeds.feedStatistics(1, feed.id)).toMatchObject({
      fail_count: 0,
      last_error: null,
      fetch_history: [{ ok: false, message: 'boom' }],
    });
  });
});

describe('updateFeed with a new address', () => {
  it('follows the new address in the feed’s place, keeping its settings', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://old.test/f'))!;
    await repo.models.feeds.updateFeed(1, feed.id, { title: 'Mine' });
    const moved = await repo.models.feeds.updateFeed(1, feed.id, {
      url: 'https://new.test/f',
    });
    expect(moved).toMatchObject({
      id: feed.id,
      url: 'https://new.test/f',
      title: 'Mine',
    });
    expect(moved!.source_id).not.toBe(feed.source_id);
    expect(
      await repo.models.feeds.getFeedByUrl(1, 'https://old.test/f'),
    ).toBeUndefined();
  });
});

describe('storyCounts', () => {
  it('counts each feed’s stories once, for its owner only', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await addFeed(db, 1, 'https://b.test/f');
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-19', [
      storyNumbered(1),
    ]);
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-20', [
      storyNumbered(1),
      storyNumbered(2),
    ]);
    expect(await repo.models.feeds.storyCounts(1)).toEqual(
      new Map([[feed.id, 2]]),
    );
    expect(await repo.models.feeds.storyCounts(2)).toEqual(
      new Map<number, number>(),
    );
  });
});

describe('sharedArticleIds', () => {
  it('names the stories this person shares, and only theirs', async () => {
    const repo = dataServices(db);
    await repo.identity.upsertUser({ sub: 'g1', email: 'a@b.com' });
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-20', [
      {
        url: 'https://x/1',
        title: 'T',
        source: '',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      },
    ]);
    const [a] = await repo.articles.sourceArticles(
      feed.source_id,
      '2026-10-20',
    );
    await new SharesService(new SharesRepository(db), {
      stories: new SharedStoriesReadModel(db),
    }).share(1, a!.id, null);
    expect(await repo.shares.sharedArticleIds(1)).toEqual(new Set([a!.id]));
    expect(await repo.shares.sharedArticleIds(2)).toEqual(new Set());
  });
});

describe('clusters and issues', () => {
  const quake = (n: number): ScrapedItem => ({
    url: `https://s${n}.test/q`,
    title: 'Quake',
    source: `S${n}`,
    favicon: '',
    summary: '',
    image: '',
    published_at: '',
    points: 0,
  });

  it('lists every article of an edition, from every source', async () => {
    const repo = dataServices(db);
    await repo.models.reading.writeEdition(1, '2026-11-01', [quake(1)]);
    await repo.models.reading.writeEdition(2, '2026-11-01', [quake(2)]);
    await repo.models.reading.writeEdition(2, '2026-10-31', [quake(3)]);
    const editionArticlesResult =
      await repo.models.feeds.editionArticles('2026-11-01');
    expect(editionArticlesResult.map((a) => a.source_id)).toEqual([1, 2]);
  });

  it('replaces an edition’s clusters', async () => {
    const repo = dataServices(db);
    await repo.models.reading.writeEdition(1, '2026-11-01', [quake(1)]);
    await repo.models.reading.writeEdition(2, '2026-11-01', [quake(2)]);
    const editionArticlesResult2 =
      await repo.models.feeds.editionArticles('2026-11-01');
    const ids = editionArticlesResult2.map((a) => a.id);
    await repo.articles.writeClusters('2026-11-01', [ids]);
    const first = await repo.articles.articlesByIds(ids);
    expect(new Set(first.map((a) => a.cluster_id)).size).toBe(1);
    await repo.articles.writeClusters('2026-11-01', []);
    const articlesByIdsResult = await repo.articles.articlesByIds(ids);
    expect(articlesByIdsResult.every((a) => a.cluster_id === null)).toBe(true);
  });

  it('reads articles by more ids than one query can bind', async () => {
    const repo = dataServices(db);
    await repo.models.reading.writeEdition(
      1,
      '2026-11-01',
      Array.from({ length: 120 }, (_, n) => ({
        ...quake(n),
        url: `https://x/${n}`,
      })),
    );
    const editionArticlesResult3 =
      await repo.models.feeds.editionArticles('2026-11-01');
    const ids = editionArticlesResult3.map((a) => a.id);
    expect(await repo.articles.articlesByIds([...ids, ...ids])).toHaveLength(
      120,
    );
  });

  it('lists the people who follow a feed', async () => {
    const a = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    await upsertUser(db, { sub: 'b', email: 'b@b.c' });
    await addFeed(db, a.id, 'https://x.test/rss');
    expect(await dataServices(db).subscriptions.readerIds()).toEqual([a.id]);
  });

  it('stores and replaces a person’s issue for a day', async () => {
    const repo = dataServices(db);
    await repo.editions.saveIssue(1, '2026-11-01', '{"groups":[]}', 'One');
    await repo.editions.saveIssue(1, '2026-11-01', '{"groups":[]}', null);
    expect(await repo.editions.getIssue(1, '2026-11-01')).toMatchObject({
      layout: '{"groups":[]}',
      briefing: null,
    });
    expect(await repo.editions.getIssue(2, '2026-11-01')).toBeUndefined();
  });
});

describe('anyWordQuery', () => {
  it('matches any word that is not too short or too common', () => {
    expect(
      archiveSearch.anyWord('What is the Rust borrow checker, and Rust?'),
    ).toBe('"rust" OR "borrow" OR "checker"');
  });

  it('is empty when no word is left', () => {
    expect(archiveSearch.anyWord('is it the?')).toBe('');
  });
});

describe('retrievePassages', () => {
  /** Person 1 follows a source with a story about rust; person 2 follows another. */
  async function setup(): Promise<{ mine: number; other: number }> {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/f'))!;
    const b = (await addFeed(db, 2, 'https://b.test/f'))!;
    await repo.models.reading.writeEdition(a.source_id, '2026-10-20', [
      story({ url: 'https://x/1', title: 'Rust', body_text: 'rust borrow' }),
    ]);
    await repo.models.reading.writeEdition(b.source_id, '2026-10-20', [
      story({
        url: 'https://x/2',
        title: 'Other',
        body_text: 'rust collector',
      }),
    ]);
    const [mine] = await repo.articles.sourceArticles(
      a.source_id,
      '2026-10-20',
    );
    const [other] = await repo.articles.sourceArticles(
      b.source_id,
      '2026-10-20',
    );
    return { mine: mine!.id, other: other!.id };
  }

  it('finds stories from followed sources by any word', async () => {
    const { mine } = await setup();
    const found = await dataServices(db).models.reading.retrievePassages(
      1,
      'borrow tips',
    );
    expect(found).toEqual([
      expect.objectContaining({ id: mine, title: 'Rust', text: 'rust borrow' }),
    ]);
  });

  it('leaves out stories the person neither follows, saved nor read', async () => {
    await setup();
    const found = await dataServices(db).models.reading.retrievePassages(
      1,
      'collector',
    );
    expect(found).toEqual([]);
  });

  it('includes a story the person read from a source they do not follow', async () => {
    const { other } = await setup();
    await db.run(
      sql`INSERT INTO reads (user_id, article_id) VALUES (1, ${other})`,
    );
    const found = await dataServices(db).models.reading.retrievePassages(
      1,
      'collector',
    );
    expect(found.map((p) => p.id)).toEqual([other]);
  });

  it('includes a story the person saved', async () => {
    const { other } = await setup();
    await db.run(
      sql`INSERT INTO saves (user_id, article_id) VALUES (1, ${other})`,
    );
    const found = await dataServices(db).models.reading.retrievePassages(
      1,
      'collector',
    );
    expect(found.map((p) => p.id)).toEqual([other]);
  });

  it('finds nothing for a question of only common words', async () => {
    await setup();
    expect(
      await dataServices(db).models.reading.retrievePassages(1, 'what is it'),
    ).toEqual([]);
  });
});

describe('conversations and messages', () => {
  it('keeps turns in order with their citations', async () => {
    const repo = dataServices(db);
    const c = await repo.assistant.addConversation(1);
    await repo.assistant.addMessage(c.id, 'user', 'Q');
    await repo.assistant.addMessage(c.id, 'assistant', 'A', [4, 5]);
    expect(await repo.assistant.listMessages(c.id)).toEqual([
      expect.objectContaining({ role: 'user', content: 'Q', citations: [] }),
      expect.objectContaining({
        role: 'assistant',
        content: 'A',
        citations: [4, 5],
      }),
    ]);
  });

  it('shows a conversation only to its owner', async () => {
    const repo = dataServices(db);
    const c = await repo.assistant.addConversation(1);
    expect(await repo.assistant.getConversation(1, c.id)).toMatchObject({
      id: c.id,
    });
    expect(await repo.assistant.getConversation(2, c.id)).toBeUndefined();
  });
});

describe('articleTitles', () => {
  it('maps ids to titles, leaving out unknown ids', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ title: 'One' }),
    ]);
    const [a] = await repo.articles.sourceArticles(source_id, '2026-10-20');
    expect(await repo.articles.articleTitles([a!.id, 999])).toEqual(
      new Map([[a!.id, 'One']]),
    );
    expect(await repo.articles.articleTitles([])).toEqual(
      new Map<number, string | null>(),
    );
  });
});

describe('suggestSources', () => {
  it('suggests what people sharing a source also follow, most shared first', async () => {
    await addFeed(db, 1, 'https://shared.test/f');
    for (const uid of [2, 3]) {
      await addFeed(db, uid, 'https://shared.test/f');
      await addFeed(db, uid, 'https://popular.test/f');
    }
    await addFeed(db, 3, 'https://niche.test/f');
    await addFeed(db, 4, 'https://stranger.test/f');
    const found = await dataServices(db).models.feeds.suggestSources(1);
    expect(found.map((s) => [s.url, s.followers])).toEqual([
      ['https://popular.test/f', 2],
      ['https://niche.test/f', 1],
    ]);
  });

  it('leaves out sources the person follows already', async () => {
    await addFeed(db, 1, 'https://shared.test/f');
    await addFeed(db, 1, 'https://popular.test/f');
    await addFeed(db, 2, 'https://shared.test/f');
    await addFeed(db, 2, 'https://popular.test/f');
    expect(await dataServices(db).models.feeds.suggestSources(1)).toEqual([]);
  });

  it('suggests nothing to someone who follows nothing', async () => {
    await addFeed(db, 2, 'https://popular.test/f');
    expect(await dataServices(db).models.feeds.suggestSources(1)).toEqual([]);
  });
});

describe('custom editions', () => {
  it('adds, changes and lists a person’s editions with their rules', async () => {
    const repo = dataServices(db);
    const added = await repo.editions.addCustomEdition(1, {
      name: 'Weekend',
      section_ids: [3],
      query: 'rust',
    });
    expect(added).toMatchObject({ section_ids: [3], query: 'rust', tag: null });
    await repo.editions.updateCustomEdition(1, added.id, {
      section_ids: [],
      tag: 't',
    });
    expect(await repo.editions.listCustomEditions(1)).toMatchObject([
      { name: 'Weekend', section_ids: [], query: 'rust', tag: 't' },
    ]);
  });

  it('never reads, changes or removes another person’s edition', async () => {
    const repo = dataServices(db);
    const { id } = await repo.editions.addCustomEdition(1, { name: 'Mine' });
    expect(await repo.editions.getCustomEdition(2, id)).toBeUndefined();
    expect(
      await repo.editions.updateCustomEdition(2, id, { name: 'Taken' }),
    ).toBeUndefined();
    expect(await repo.editions.removeCustomEdition(2, id)).toBe(false);
    const getCustomEditionResult = await repo.editions.getCustomEdition(1, id);
    expect(getCustomEditionResult?.name).toBe('Mine');
  });

  it('removes an edition with the issues it printed', async () => {
    const repo = dataServices(db);
    const { id } = await repo.editions.addCustomEdition(1, { name: 'Gone' });
    await repo.editions.saveEditionIssue(
      id,
      '2026-11-01',
      '{"groups":[]}',
      null,
    );
    expect(await repo.editions.removeCustomEdition(1, id)).toBe(true);
    expect(
      await repo.editions.getEditionIssue(id, '2026-11-01'),
    ).toBeUndefined();
  });

  it('stores and replaces an edition’s issue for a day', async () => {
    const repo = dataServices(db);
    await repo.editions.saveEditionIssue(
      4,
      '2026-11-01',
      '{"groups":[]}',
      'One',
    );
    await repo.editions.saveEditionIssue(
      4,
      '2026-11-01',
      '{"groups":[]}',
      'Two',
    );
    expect(await repo.editions.getEditionIssue(4, '2026-11-01')).toMatchObject({
      briefing: 'Two',
    });
  });

  it('lists every person’s editions for the daily run', async () => {
    const repo = dataServices(db);
    await repo.editions.addCustomEdition(1, { name: 'A' });
    await repo.editions.addCustomEdition(2, { name: 'B' });
    const allCustomEditionsResult = await repo.editions.allCustomEditions();
    expect(allCustomEditionsResult.map((event) => event.name)).toEqual([
      'A',
      'B',
    ]);
  });
});

describe('trendingArticles', () => {
  const scraped = (n: number, words = 1) => ({
    url: `https://t/${n}`,
    title: `T${n}`,
    source: '',
    favicon: '',
    summary: '',
    image: '',
    published_at: '',
    points: 0,
    body_text: Array.from({ length: words }, () => 'word').join(' '),
  });

  /**
   * Four readers following one feed with three stories (the third 700 words
   * long); returns their ids and the story ids, oldest first.
   */
  async function seed(): Promise<{
    people: readonly [number, number, number, number];
    ids: number[];
  }> {
    const repo = dataServices(db);
    const join = async (name: string): Promise<number> => {
      const { id } = await upsertUser(db, { sub: name, email: `${name}@b.c` });
      await addFeed(db, id, 'https://t/rss');
      return id;
    };
    const people = [
      await join('a'),
      await join('b'),
      await join('c'),
      await join('d'),
    ] as const;
    const feed = await dataServices(db).models.feeds.getFeedByUrl(
      people[0],
      'https://t/rss',
    );
    await repo.models.reading.writeEdition(feed!.source_id, '2026-11-01', [
      scraped(1),
      scraped(2, 300),
      scraped(3, 700),
    ]);
    const sourceArticlesResult5 = await repo.articles.sourceArticles(
      feed!.source_id,
      '2026-11-01',
    );
    const ids = sourceArticlesResult5
      .map((x) => x.id)
      .toSorted((x, y) => x - y);
    return { people, ids };
  }

  const EVER = '2000-01-01 00:00:00';

  /** `person` read `article` for `seconds`. */
  async function read(person: number, article: number, seconds = 0) {
    const repo = dataServices(db);
    await repo.models.reading.markRead(person, article);
    if (seconds) {
      await repo.reading.recordReadTime(person, article, seconds);
    }
  }

  const rank = async (
    person: number,
    query: Partial<
      Parameters<Data['models']['reading']['trendingArticles']>[1]
    >,
  ) => {
    const trending = await dataServices(db).models.reading.trendingArticles(
      person,
      {
        order: 'reads',
        since: EVER,
        limit: 10,
        ...query,
      },
    );
    return trending.map((r) => [r.article.id, r.count]);
  };

  it('ranks by distinct readers, leaving out a story only one person read', async () => {
    const { people, ids } = await seed();
    const [a, b, c] = people;
    await read(a, ids[0]!);
    await read(b, ids[0]!);
    await read(c, ids[0]!);
    await read(a, ids[1]!);
    await read(b, ids[1]!);
    await read(c, ids[2]!);
    expect(await rank(a, {})).toEqual([
      [ids[0], 3],
      [ids[1], 2],
    ]);
  });

  it('pages after a place in the list, and serves it from the end', async () => {
    const { people, ids } = await seed();
    const [a, b] = people;
    for (const id of ids) {
      await read(a, id);
      await read(b, id);
    }
    const repo = dataServices(db);
    const page = async (
      query: Partial<
        Parameters<Data['models']['reading']['trendingArticles']>[1]
      >,
    ) =>
      repo.models.reading.trendingArticles(a, {
        order: 'reads',
        since: EVER,
        limit: 1,
        ...query,
      });
    const first = await page({});
    expect(first.map((r) => [r.article.id, r.position])).toEqual([
      [ids[2], 0],
      [ids[1], 1],
    ]);
    const pageResult = await page({ after: { position: 0, id: ids[2]! } });
    expect(pageResult.map((r) => r.article.id)).toEqual([ids[1], ids[0]]);
    const pageResult2 = await page({ sort: 'oldest' });
    expect(pageResult2.map((r) => r.article.id)).toEqual([ids[0], ids[1]]);
  });

  it('leaves out what the person read when asked for unread', async () => {
    const { people, ids } = await seed();
    const [a, b, c] = people;
    await read(b, ids[0]!);
    await read(c, ids[0]!);
    await read(b, ids[1]!);
    await read(c, ids[1]!);
    await read(a, ids[1]!);
    expect(await rank(a, { unread: true })).toEqual([[ids[0], 2]]);
  });

  it('ranks by seconds spent, counting only reads of 3 seconds or more', async () => {
    const { people, ids } = await seed();
    const [a, b, c] = people;
    await read(a, ids[0]!, 100);
    await read(b, ids[0]!, 2);
    await read(a, ids[1]!, 10);
    await read(b, ids[1]!, 5000);
    expect(await rank(a, { order: 'read_time' })).toEqual([[ids[1], 1210]]);
    await read(c, ids[0]!, 3);
    expect(await rank(a, { order: 'read_time' })).toEqual([
      [ids[1], 1210],
      [ids[0], 103],
    ]);
  });

  it('ranks long reads by readers who read a long story through', async () => {
    const { people, ids } = await seed();
    const [a, b, c] = people;
    // 700 words need 45 seconds; the 300-word story is too short.
    await read(a, ids[2]!, 45);
    await read(b, ids[2]!, 60);
    await read(c, ids[2]!, 44);
    await read(a, ids[1]!, 600);
    await read(b, ids[1]!, 600);
    expect(await rank(a, { order: 'long_reads' })).toEqual([[ids[2], 2]]);
  });

  it('ranks good reads: deep readers and a save, or four deep readers', async () => {
    const repo = dataServices(db);
    const { people, ids } = await seed();
    const [a, b, c, d] = people;
    await read(a, ids[1]!, 30);
    await read(b, ids[1]!, 30);
    expect(await rank(a, { order: 'good_reads' })).toEqual([]);
    await repo.models.reading.saveArticle(c, ids[1]!, []);
    expect(await rank(a, { order: 'good_reads' })).toEqual([[ids[1], 2]]);
    for (const p of [a, b, c, d]) {
      await read(p, ids[2]!, 40);
    }
    await read(a, ids[0]!, 600);
    await read(b, ids[0]!, 600);
    await repo.models.reading.saveArticle(c, ids[0]!, []);
    // A saved story leads; the one-word story is too short to count.
    expect(await rank(a, { order: 'good_reads' })).toEqual([
      [ids[1], 2],
      [ids[2], 4],
    ]);
  });

  it('ranks saves by distinct savers, and counts nothing before the window', async () => {
    const repo = dataServices(db);
    const { people, ids } = await seed();
    const [a, b] = people;
    await repo.models.reading.saveArticle(a, ids[1]!, []);
    expect(await rank(a, { order: 'saves' })).toEqual([]);
    await repo.models.reading.saveArticle(b, ids[1]!, []);
    expect(await rank(a, { order: 'saves' })).toEqual([[ids[1], 2]]);
    expect(
      await rank(a, { order: 'saves', since: '2999-01-01 00:00:00' }),
    ).toEqual([]);
  });

  it('leaves out stories from sources the person does not follow', async () => {
    const { people, ids } = await seed();
    const [a, b] = people;
    await read(a, ids[0]!);
    await read(b, ids[0]!);
    const upsertUserResult = await upsertUser(db, { sub: 'x', email: 'x@b.c' });
    const stranger = upsertUserResult.id;
    expect(await rank(stranger, {})).toEqual([]);
  });
});

describe('recordReadTime', () => {
  it('keeps the longest time, capped at twenty minutes', async () => {
    const repo = dataServices(db);
    const upsertUserResult2 = await upsertUser(db, {
      sub: 'r',
      email: 'r@b.c',
    });
    const user = upsertUserResult2.id;
    const feed = (await addFeed(db, user, 'https://t/rss'))!;
    await repo.models.reading.writeEdition(feed.source_id, '2026-11-01', [
      {
        url: 'https://t/1',
        title: 'T',
        source: '',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      },
    ]);
    const [article] = await repo.articles.sourceArticles(
      feed.source_id,
      '2026-11-01',
    );
    expect(
      await repo.reading.recordReadTime(user, article!.id, 30),
    ).toBeUndefined();
    await repo.models.reading.markRead(user, article!.id);
    expect(await repo.reading.recordReadTime(user, article!.id, 30)).toBe(30);
    expect(await repo.reading.recordReadTime(user, article!.id, 10)).toBe(30);
    expect(await repo.reading.recordReadTime(user, article!.id, 99_999)).toBe(
      1200,
    );
  });
});

describe('trendingSources', () => {
  /** Sources a, b, c followed by these many people, each with a story. */
  async function seed(): Promise<{
    people: readonly [number, number, number];
    sources: number[];
    stories: number[];
  }> {
    const repo = dataServices(db);
    const join = async (name: string): Promise<number> => {
      const { id } = await upsertUser(db, { sub: name, email: `${name}@b.c` });
      return id;
    };
    const people = [await join('a'), await join('b'), await join('c')] as const;
    const sources: number[] = [];
    const stories: number[] = [];
    for (const [n, followers] of [
      [1, 3],
      [2, 3],
      [3, 1],
    ] as const) {
      let source = 0;
      for (const p of people.slice(0, followers)) {
        source = (await addFeed(db, p, `https://s${n}/rss`))!.source_id;
      }
      await repo.models.reading.writeEdition(source, '2026-11-01', [
        {
          url: `https://s${n}/1`,
          title: `S${n}`,
          source: '',
          favicon: '',
          summary: '',
          image: '',
          published_at: '',
          points: 0,
        },
      ]);
      sources.push(source);
      const sourceArticlesResult6 = await repo.articles.sourceArticles(
        source,
        '2026-11-01',
      );
      stories.push(sourceArticlesResult6[0]!.id);
    }
    return { people, sources, stories };
  }

  const query = {
    since: '2000-01-01 00:00:00',
    freshSince: '2026-01-01',
    days: 30,
    now: new Date().toISOString().slice(0, 19).replace('T', ' '),
    limit: 10,
  };

  it('ranks sources by distinct readers across everyone', async () => {
    const repo = dataServices(db);
    const { people, sources, stories } = await seed();
    const [a, b, c] = people;
    for (const p of [a, b, c]) {
      await repo.models.reading.markRead(p, stories[1]!);
    }
    for (const p of [a, b]) {
      await repo.models.reading.markRead(p, stories[0]!);
    }
    const trendingSourcesResult = await repo.models.reading.trendingSources({
      ...query,
      order: 'reads',
    });
    expect(
      trendingSourcesResult.map((s) => [s.id, s.count, s.followers]),
    ).toEqual([
      [sources[1], 3, 3],
      [sources[0], 2, 3],
    ]);
  });

  it('leaves out a source one person follows or reads, and stale ones', async () => {
    const repo = dataServices(db);
    const { people, stories } = await seed();
    await repo.models.reading.markRead(people[0], stories[2]!);
    await repo.models.reading.markRead(people[0], stories[0]!);
    expect(
      await repo.models.reading.trendingSources({ ...query, order: 'reads' }),
    ).toEqual([]);
    for (const p of people) {
      await repo.models.reading.markRead(p, stories[1]!);
    }
    expect(
      await repo.models.reading.trendingSources({
        ...query,
        order: 'reads',
        freshSince: '2027-01-01',
      }),
    ).toEqual([]);
  });

  it('ranks by seconds read, and pages on', async () => {
    const repo = dataServices(db);
    const { people, sources, stories } = await seed();
    for (const p of people) {
      await repo.models.reading.markRead(p, stories[0]!);
      await repo.reading.recordReadTime(p, stories[0]!, 50);
    }
    for (const p of people.slice(0, 2)) {
      await repo.models.reading.markRead(p, stories[1]!);
      await repo.reading.recordReadTime(p, stories[1]!, 10);
    }
    const ranked = await repo.models.reading.trendingSources({
      ...query,
      order: 'read_time',
    });
    expect(ranked.map((s) => [s.id, s.count])).toEqual([
      [sources[0], 150],
      [sources[1], 20],
    ]);
    const trendingSourcesResult2 = await repo.models.reading.trendingSources({
      ...query,
      order: 'read_time',
      after: { count: 150, id: sources[0]! },
    });
    expect(trendingSourcesResult2.map((s) => s.id)).toEqual([sources[1]]);
  });

  it('ranks new followers, counting older ones less, from a score of four', async () => {
    const repo = dataServices(db);
    const { people, sources } = await seed();
    const ranked = async () =>
      repo.models.reading.trendingSources({ ...query, order: 'follows' });
    // Three people followed today: a score of 3, under the threshold.
    expect(await ranked()).toEqual([]);
    const upsertUserResult4 = await upsertUser(db, {
      sub: 'd',
      email: 'd@b.c',
    });
    const late = upsertUserResult4.id;
    await addFeed(db, late, 'https://s1/rss');
    const rankedResult = await ranked();
    expect(rankedResult.map((s) => [s.id, s.count])).toEqual([[sources[0], 4]]);
    expect(people).toHaveLength(3);
  });
});

describe('removeSection and custom editions', () => {
  it('drops the removed section from the editions that printed it', async () => {
    const repo = dataServices(db);
    const keep = await repo.subscriptions.addSection(1, 'Keep');
    const gone = await repo.subscriptions.addSection(1, 'Gone');
    const { id } = await repo.editions.addCustomEdition(1, {
      name: 'Weekend',
      section_ids: [keep.id, gone.id],
    });
    await repo.models.feeds.removeSection(1, gone.id);
    const getCustomEditionResult2 = await repo.editions.getCustomEdition(1, id);
    expect(getCustomEditionResult2?.section_ids).toEqual([keep.id]);
  });
});

describe('listEditions', () => {
  it('leaves out the days only a muted feed has', async () => {
    const repo = dataServices(db);
    const loud = (await addFeed(db, 1, 'https://a.test/loud'))!;
    const quiet = (await addFeed(db, 1, 'https://a.test/quiet'))!;
    const item = {
      url: 'https://x/1',
      title: 'One',
      source: '',
      favicon: '',
      summary: '',
      image: '',
      published_at: '',
      points: 0,
    };
    await repo.models.reading.writeEdition(loud.source_id, '2026-10-20', [
      item,
    ]);
    await repo.models.reading.writeEdition(quiet.source_id, '2026-10-21', [
      item,
    ]);
    await repo.models.feeds.updateFeed(1, quiet.id, { muted: true });
    expect(await repo.models.feeds.listEditions(1)).toEqual(['2026-10-20']);
  });
});

describe('feed order and timed mutes', () => {
  it('lists feeds in the order the person gave them', async () => {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/a'))!;
    const b = (await addFeed(db, 1, 'https://a.test/b'))!;
    await repo.models.feeds.updateFeed(1, a.id, { position: 2 });
    await repo.models.feeds.updateFeed(1, b.id, { position: 1 });
    const listFeedsResult3 = await listFeeds(db, 1);
    expect(listFeedsResult3.map((f) => f.id)).toEqual([b.id, a.id]);
  });

  it('counts a feed as muted only until its mute runs out', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.feeds.updateFeed(1, feed.id, {
      muted: true,
      muted_until: '2999-01-01 00:00:00',
    });
    const getFeedResult3 = await repo.models.feeds.getFeed(1, feed.id);
    expect(getFeedResult3?.muted).toBe(true);
    await repo.models.feeds.updateFeed(1, feed.id, {
      muted_until: '2000-01-01 00:00:00',
    });
    const getFeedResult4 = await repo.models.feeds.getFeed(1, feed.id);
    expect(getFeedResult4?.muted).toBe(false);
  });

  it('forgets when a mute was to run out once the feed is unmuted', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.feeds.updateFeed(1, feed.id, {
      muted: true,
      muted_until: '2999-01-01 00:00:00',
    });
    await repo.models.feeds.updateFeed(1, feed.id, { muted: false });
    const getFeedResult5 = await repo.models.feeds.getFeed(1, feed.id);
    expect(getFeedResult5?.muted_until).toBeNull();
  });
});

describe('nested sections', () => {
  it('lists each section followed by the sections nested in it', async () => {
    const repo = dataServices(db);
    const b = await repo.subscriptions.addSection(1, 'B', 1);
    const a = await repo.subscriptions.addSection(1, 'A', 0);
    await repo.subscriptions.addSection(1, 'B2', undefined, b.id);
    await repo.subscriptions.addSection(1, 'A1', undefined, a.id);
    const listSectionsResult2 = await repo.subscriptions.listSections(1);
    expect(listSectionsResult2.map((s) => s.name)).toEqual([
      'A',
      'A1',
      'B',
      'B2',
    ]);
  });

  it('puts a new nested section after its siblings only', async () => {
    const repo = dataServices(db);
    const top = await repo.subscriptions.addSection(1, 'Top');
    await repo.subscriptions.addSection(1, 'Other');
    const addSectionResult = await repo.subscriptions.addSection(
      1,
      'Child',
      undefined,
      top.id,
    );
    expect(addSectionResult.position).toBe(0);
  });

  it('allows a parent that is the person’s and outside the section', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addSection(1, 'A');
    const b = await repo.subscriptions.addSection(1, 'B', undefined, a.id);
    const c = await repo.subscriptions.addSection(1, 'C');
    const theirs = await repo.subscriptions.addSection(2, 'Theirs');
    expect(await repo.subscriptions.canNestUnder(1, c.id, b.id)).toBe(true);
    expect(await repo.subscriptions.canNestUnder(1, undefined, a.id)).toBe(
      true,
    );
    expect(await repo.subscriptions.canNestUnder(1, a.id, a.id)).toBe(false);
    expect(await repo.subscriptions.canNestUnder(1, a.id, b.id)).toBe(false);
    expect(await repo.subscriptions.canNestUnder(1, c.id, theirs.id)).toBe(
      false,
    );
    expect(await repo.subscriptions.canNestUnder(1, c.id, 999)).toBe(false);
  });

  it('moves a section under another, and back to the top level', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addSection(1, 'A');
    const b = await repo.subscriptions.addSection(1, 'B');
    const updateSectionResult = await repo.subscriptions.updateSection(
      1,
      b.id,
      {
        parent_id: a.id,
      },
    );
    expect(updateSectionResult?.parent_id).toBe(a.id);
    const updateSectionResult2 = await repo.subscriptions.updateSection(
      1,
      b.id,
      {
        parent_id: null,
      },
    );
    expect(updateSectionResult2?.parent_id).toBeNull();
  });

  it('moves the sections inside a removed one up to its parent', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addSection(1, 'A');
    const b = await repo.subscriptions.addSection(1, 'B', undefined, a.id);
    const c = await repo.subscriptions.addSection(1, 'C', undefined, b.id);
    await repo.models.feeds.removeSection(1, b.id);
    const getSectionResult = await repo.subscriptions.getSection(1, c.id);
    expect(getSectionResult?.parent_id).toBe(a.id);
  });
});

const section = (
  id: number,
  name: string,
  parentId: number | null,
): Section => ({
  id,
  user_id: 1,
  name,
  position: 0,
  parent_id: parentId,
  icon: null,
  auto_mark_read_days: null,
  created_at: null,
});

describe('treeOrder', () => {
  it('puts each section before the ones nested in it', () => {
    expect(
      sectionTree
        .order([section(2, 'Child', 1), section(1, 'Top', null)])
        .map((s) => s.id),
    ).toEqual([1, 2]);
  });

  it('counts a section whose parent is gone as top level', () => {
    expect(
      sectionTree.order([section(2, 'Orphan', 9)]).map((s) => s.id),
    ).toEqual([2]);
  });

  it('still lists sections caught in a loop', () => {
    expect(
      sectionTree
        .order([section(1, 'A', 2), section(2, 'B', 1)])
        .map((s) => s.id)
        .toSorted((a, b) => a - b),
    ).toEqual([1, 2]);
  });
});

describe('sectionAndDescendants', () => {
  it('finds a section and every section under it, however deep', () => {
    const all = [
      section(1, 'A', null),
      section(2, 'B', 1),
      section(3, 'C', 2),
      section(4, 'D', null),
    ];
    expect(
      [...sectionTree.descendants(all, 1)].toSorted((a, b) => a - b),
    ).toEqual([1, 2, 3]);
  });
});

describe('sectionPath', () => {
  it('names a section after the sections it is in', () => {
    const all = [section(1, 'Tech', null), section(2, 'AI', 1)];
    expect(sectionTree.path(all, 2)).toBe('Tech · AI');
    expect(sectionTree.path(all, 1)).toBe('Tech');
  });

  it('stops at a loop rather than running forever', () => {
    expect(sectionTree.path([section(1, 'A', 2), section(2, 'B', 1)], 1)).toBe(
      'B · A',
    );
  });
});

describe('cluster siblings, issue lists and source counts', () => {
  const scraped = (
    n: number,
    over: Partial<ScrapedItem> = {},
  ): ScrapedItem => ({
    url: `https://s.test/${n}`,
    title: 'Quake',
    source: 'S',
    favicon: '',
    summary: '',
    image: '',
    published_at: '',
    points: 0,
    ...over,
  });

  it('lists the other copies the person can read', async () => {
    const repo = dataServices(db);
    const user = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const a = await addFeed(db, user.id, 'https://a.test/rss');
    const b = await addFeed(db, user.id, 'https://b.test/rss');
    await repo.models.reading.writeEdition(a!.source_id, '2026-11-01', [
      scraped(1),
    ]);
    await repo.models.reading.writeEdition(b!.source_id, '2026-11-01', [
      scraped(2),
    ]);
    await repo.models.reading.writeEdition(99, '2026-11-01', [scraped(3)]);
    const editionArticlesResult4 =
      await repo.models.feeds.editionArticles('2026-11-01');
    const ids = editionArticlesResult4.map((x) => x.id);
    await repo.articles.writeClusters('2026-11-01', [ids]);
    const [first, second] = ids;
    expect(await repo.models.feeds.clusterSiblingIds(user.id, first!)).toEqual([
      second,
    ]);
  });

  it('lists no copies of a story in no cluster, or not the person’s', async () => {
    const repo = dataServices(db);
    const user = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const a = await addFeed(db, user.id, 'https://a.test/rss');
    await repo.models.reading.writeEdition(a!.source_id, '2026-11-01', [
      scraped(1),
    ]);
    const [only] = await repo.models.feeds.editionArticles('2026-11-01');
    expect(
      await repo.models.feeds.clusterSiblingIds(user.id, only!.id),
    ).toEqual([]);
    expect(
      await repo.models.feeds.clusterSiblingIds(user.id + 1, only!.id),
    ).toEqual([]);
  });

  it('carries the source title for clustering', async () => {
    const repo = dataServices(db);
    const user = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const a = await addFeed(db, user.id, 'https://a.test/rss', 'Alpha');
    await repo.models.reading.writeEdition(a!.source_id, '2026-11-01', [
      scraped(1),
    ]);
    const [row] = await repo.models.feeds.editionArticles('2026-11-01');
    expect(row).toHaveProperty('feed_title');
  });

  it('lists a person’s issues newest first, before a date', async () => {
    const repo = dataServices(db);
    for (const d of ['2026-10-30', '2026-10-31', '2026-11-01']) {
      await repo.editions.saveIssue(1, d, '{"groups":[]}', d);
    }
    await repo.editions.saveIssue(2, '2026-11-01', '{"groups":[]}', null);
    const listIssuesResult = await repo.editions.listIssues(1, 2);
    expect(listIssuesResult.map((index) => index.date)).toEqual([
      '2026-11-01',
      '2026-10-31',
    ]);
    const listIssuesResult2 = await repo.editions.listIssues(
      1,
      5,
      '2026-10-31',
    );
    expect(listIssuesResult2.map((index) => index.date)).toEqual([
      '2026-10-30',
    ]);
  });

  it('keeps the stories a stored note covers', async () => {
    const repo = dataServices(db);
    await repo.editions.saveIssue(1, '2026-11-01', '{"groups":[]}', 'N', '[1]');
    const getIssueResult = await repo.editions.getIssue(1, '2026-11-01');
    expect(getIssueResult?.briefing_stories).toBe('[1]');
  });

  it('counts each source’s stories since a date', async () => {
    const repo = dataServices(db);
    await repo.models.reading.writeEdition(1, '2026-10-01', [scraped(1)]);
    await repo.models.reading.writeEdition(1, '2026-10-20', [
      scraped(2),
      scraped(3),
    ]);
    const counts = await repo.articles.sourceCounts([1, 2], '2026-10-15');
    expect(counts.get(1)).toBe(2);
    expect(counts.has(2)).toBe(false);
  });

  it('lists the sources of what a person read', async () => {
    const repo = dataServices(db);
    const user = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const a = await addFeed(db, user.id, 'https://a.test/rss');
    await repo.models.reading.writeEdition(a!.source_id, '2026-11-01', [
      scraped(1),
    ]);
    const [row] = await repo.models.feeds.editionArticles('2026-11-01');
    await repo.models.reading.markRead(user.id, row!.id);
    expect([...(await repo.models.reading.readSourceIds(user.id))]).toEqual([
      a!.source_id,
    ]);
  });
});

describe('feeds in several sections', () => {
  it('files a feed in several sections, printing under the first', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addSection(1, 'A');
    const b = await repo.subscriptions.addSection(1, 'B');
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    expect(
      await repo.models.feeds.updateFeed(1, feed.id, {
        section_ids: [b.id, a.id],
      }),
    ).toMatchObject({ section_id: b.id, section_ids: [b.id, a.id] });
    const updateFeedResult2 = await repo.models.feeds.updateFeed(1, feed.id, {
      section_ids: [],
    });
    expect(updateFeedResult2?.section_ids).toEqual([]);
  });

  it('keeps the other sections when only the print section changes', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addSection(1, 'A');
    const b = await repo.subscriptions.addSection(1, 'B');
    const c = await repo.subscriptions.addSection(1, 'C');
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.feeds.updateFeed(1, feed.id, {
      section_ids: [a.id, b.id],
    });
    const updateFeedResult3 = await repo.models.feeds.updateFeed(1, feed.id, {
      section_id: c.id,
    });
    expect(updateFeedResult3?.section_ids).toEqual([c.id, b.id]);
    const updateFeedResult4 = await repo.models.feeds.updateFeed(1, feed.id, {
      section_id: b.id,
    });
    expect(updateFeedResult4?.section_ids).toEqual([b.id]);
  });

  it('moves a feed to its next section when its print section is removed', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addSection(1, 'A');
    const b = await repo.subscriptions.addSection(1, 'B');
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.feeds.updateFeed(1, feed.id, {
      section_ids: [a.id, b.id],
    });
    await repo.models.feeds.removeSection(1, a.id);
    const getFeedResult6 = await repo.models.feeds.getFeed(1, feed.id);
    expect(getFeedResult6?.section_ids).toEqual([b.id]);
  });

  it('forgets the sections of a feed that is unfollowed', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addSection(1, 'A');
    const b = await repo.subscriptions.addSection(1, 'B');
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.feeds.updateFeed(1, feed.id, {
      section_ids: [a.id, b.id],
    });
    await repo.subscriptions.removeFeed(1, feed.id);
    const addFeedResult = await addFeed(db, 1, 'https://a.test/f');
    expect(addFeedResult?.section_ids).toEqual([]);
  });
});

describe('moveFeeds and removeFeeds', () => {
  it('moves only the caller’s feeds and counts them', async () => {
    const repo = dataServices(db);
    const s = await repo.subscriptions.addSection(1, 'S');
    const a = (await addFeed(db, 1, 'https://a.test/a'))!;
    const theirs = (await addFeed(db, 2, 'https://a.test/b'))!;
    expect(
      await repo.models.feeds.moveFeeds(1, [a.id, a.id, theirs.id, 999], s.id),
    ).toBe(1);
    const getFeedResult7 = await repo.models.feeds.getFeed(1, a.id);
    expect(getFeedResult7?.section_id).toBe(s.id);
    const getFeedResult8 = await repo.models.feeds.getFeed(2, theirs.id);
    expect(getFeedResult8?.section_id).toBeNull();
  });

  it('removes only the caller’s feeds and counts them', async () => {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/a'))!;
    const theirs = (await addFeed(db, 2, 'https://a.test/b'))!;
    expect(await repo.subscriptions.removeFeeds(1, [a.id, theirs.id])).toBe(1);
    expect(await listFeeds(db, 1)).toEqual([]);
    expect(await listFeeds(db, 2)).toHaveLength(1);
  });
});

describe('removeSection with its feeds', () => {
  it('unfollows the feeds only inside it and removes the sections in it', async () => {
    const repo = dataServices(db);
    const top = await repo.subscriptions.addSection(1, 'Top');
    const inner = await repo.subscriptions.addSection(
      1,
      'Inner',
      undefined,
      top.id,
    );
    const other = await repo.subscriptions.addSection(1, 'Other');
    const only = (await addFeed(db, 1, 'https://a.test/only'))!;
    const deep = (await addFeed(db, 1, 'https://a.test/deep'))!;
    const shared = (await addFeed(db, 1, 'https://a.test/shared'))!;
    const loose = (await addFeed(db, 1, 'https://a.test/loose'))!;
    await repo.models.feeds.updateFeed(1, only.id, { section_id: top.id });
    await repo.models.feeds.updateFeed(1, deep.id, { section_id: inner.id });
    await repo.models.feeds.updateFeed(1, shared.id, {
      section_ids: [top.id, other.id],
    });
    expect(await repo.models.feeds.removeSection(1, top.id, true)).toBe(true);
    const listSectionsResult3 = await repo.subscriptions.listSections(1);
    expect(listSectionsResult3.map((s) => s.name)).toEqual(['Other']);
    const listFeedsResult4 = await listFeeds(db, 1);
    expect(listFeedsResult4.map((f) => [f.id, f.section_ids])).toEqual([
      [shared.id, [other.id]],
      [loose.id, []],
    ]);
  });

  it('removes nothing of another person’s', async () => {
    const repo = dataServices(db);
    const s = await repo.subscriptions.addSection(1, 'S');
    expect(await repo.models.feeds.removeSection(2, s.id, true)).toBe(false);
    expect(await repo.subscriptions.listSections(1)).toHaveLength(1);
  });
});

describe('section icons and days', () => {
  it('stores an icon and the days, and clears them', async () => {
    const repo = dataServices(db);
    const s = await repo.subscriptions.addSection(1, 'S');
    expect(
      await repo.subscriptions.updateSection(1, s.id, {
        icon: '{"type":"emoji","data":"📰"}',
        auto_mark_read_days: 3,
      }),
    ).toMatchObject({
      icon: '{"type":"emoji","data":"📰"}',
      auto_mark_read_days: 3,
    });
    expect(
      await repo.subscriptions.updateSection(1, s.id, {
        icon: null,
        auto_mark_read_days: null,
      }),
    ).toMatchObject({ icon: null, auto_mark_read_days: null });
  });
});

describe('listEditions with a timed mute', () => {
  it('counts a feed whose mute has run out', async () => {
    const repo = dataServices(db);
    const feed = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(feed.source_id, '2026-10-20', [
      {
        url: 'https://x/1',
        title: 'One',
        source: '',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      },
    ]);
    await repo.models.feeds.updateFeed(1, feed.id, {
      muted: true,
      muted_until: '2000-01-01 00:00:00',
    });
    expect(await repo.models.feeds.listEditions(1)).toEqual(['2026-10-20']);
  });
});

const filed = (sectionId: number | null, days: number | null = null) => ({
  section_id: sectionId,
  section_ids: sectionId === null ? [] : [sectionId],
  auto_mark_read_days: days,
});

describe('autoMarkReadDays', () => {
  const sections = [
    { ...section(1, 'Top', null), auto_mark_read_days: 30 },
    section(2, 'Mid', 1),
    { ...section(3, 'Off', 1), auto_mark_read_days: 0 },
  ];

  it('takes the feed’s own setting first', () => {
    expect(feedFiling.autoMarkReadDays(filed(2, 5), sections)).toBe(5);
    expect(feedFiling.autoMarkReadDays(filed(2, 0), sections)).toBeUndefined();
  });

  it('inherits from the nearest section above that has one', () => {
    expect(feedFiling.autoMarkReadDays(filed(2), sections)).toBe(30);
  });

  it('reads 0 on a section as never', () => {
    expect(feedFiling.autoMarkReadDays(filed(3), sections)).toBeUndefined();
  });

  it('marks nothing read for a feed under no section', () => {
    expect(feedFiling.autoMarkReadDays(filed(null), sections)).toBeUndefined();
  });

  it('falls back to the person’s own days when nothing above says', () => {
    expect(feedFiling.autoMarkReadDays(filed(null), sections, 7)).toBe(7);
  });

  it('lets a section’s 0 win over the person’s days', () => {
    expect(feedFiling.autoMarkReadDays(filed(3), sections, 7)).toBeUndefined();
  });
});

describe('filedIn', () => {
  it('matches a feed filed in any of the sections', () => {
    const feed = { ...filed(1), section_ids: [1, 4] };
    expect(feedFiling.filedIn(feed, new Set([4]))).toBe(true);
    expect(feedFiling.filedIn(feed, new Set([2]))).toBe(false);
  });
});

describe('sectionNames', () => {
  it('lists the names from the outermost section in', () => {
    expect(
      sectionTree.names([section(1, 'Tech', null), section(2, 'AI', 1)], 2),
    ).toEqual(['Tech', 'AI']);
  });
});

describe('archive helpers', () => {
  /** Person 1 follows a feed with two stories in today's edition. */
  async function seeded() {
    await upsertUser(db, { sub: 'g1', email: 'a@b.com' });
    const repo = dataServices(db);
    const feed = (await repo.models.feeds.addFeed(1, 'https://a.test/f'))!;
    const today = new Date().toISOString().slice(0, 10);
    const scraped = (url: string, title: string): ScrapedItem => ({
      url,
      title,
      source: 'a.test',
      image: '',
      favicon: '',
      summary: '',
      published_at: '',
      points: 0,
    });
    await repo.models.reading.writeEdition(feed.source_id, today, [
      scraped('https://a.test/1', 'One'),
      scraped('https://www.a.test/2', 'Two'),
    ]);
    const searchArticlesResult2 = await repo.models.feeds.searchArticles(1, {
      limit: 5,
    });
    const ids = searchArticlesResult2.map((a) => a.id);
    return { repo, feed, ids, today };
  }

  it('annotates a save, and only a save', async () => {
    const { repo, ids } = await seeded();
    await repo.models.reading.saveArticle(1, ids[0]!, []);
    expect([
      await repo.models.reading.annotateSave(1, ids[0]!, {
        notes: 'n',
        highlights: ['h'],
      }),
      await repo.models.reading.annotateSave(1, ids[1]!, { notes: 'n' }),
    ]).toEqual([
      expect.objectContaining({ notes: 'n', highlights: ['h'] }),
      undefined,
    ]);
  });

  it('counts stories per month and unread stories per feed', async () => {
    const { repo, feed, ids } = await seeded();
    await repo.models.reading.markRead(1, ids[0]!);
    const storiesPerMonthResult = await repo.models.feeds.storiesPerMonth(1);
    const unreadCountsResult = await repo.models.reading.unreadCounts(1);
    expect([
      storiesPerMonthResult.get(feed.id),
      unreadCountsResult.get(feed.id),
    ]).toEqual([2, 1]);
  });

  it('sums up the archive', async () => {
    const { repo, feed, today } = await seeded();
    expect(await repo.models.reading.archiveStats(1)).toEqual({
      articles: 2,
      editions: 1,
      oldest_edition: today,
      newest_edition: today,
      saved: 0,
      read: 0,
      feeds: [{ feed_id: feed.id, title: 'https://a.test/f', articles: 2 }],
    });
  });

  it('searches by site, including the sites under it', async () => {
    const { repo } = await seeded();
    const titles = async (domain: string) => {
      const articles = await repo.models.feeds.searchArticles(1, {
        domain,
        limit: 5,
      });
      return articles.map((a) => a.title);
    };
    expect([await titles('a.test'), await titles('b.test')]).toEqual([
      ['Two', 'One'],
      [],
    ]);
    expect(await titles(' ..A.test.. ')).toEqual(['Two', 'One']);
  });

  it('lists oldest first, continuing after an id', async () => {
    const { repo, ids } = await seeded();
    const oldest = await repo.models.feeds.searchArticles(1, {
      oldest: true,
      limit: 5,
    });
    const after = await repo.models.feeds.searchArticles(1, {
      oldest: true,
      before: oldest[0]!.id,
      limit: 5,
    });
    expect([oldest.map((a) => a.id), after.length]).toEqual([
      [...ids].toReversed(),
      1,
    ]);
  });

  it('narrows to feeds and editions, only the caller’s feeds', async () => {
    const { repo, feed, today } = await seeded();
    const feedArticles = await repo.models.feeds.searchArticles(1, {
      feeds: [feed.id],
      limit: 5,
    });
    const otherPersonArticles = await repo.models.feeds.searchArticles(2, {
      feeds: [feed.id],
      limit: 5,
    });
    const olderArticles = await repo.models.feeds.searchArticles(1, {
      to: '2000-01-01',
      limit: 5,
    });
    const newerArticles = await repo.models.feeds.searchArticles(1, {
      from: today,
      limit: 5,
    });
    expect([
      feedArticles.length,
      otherPersonArticles.length,
      olderArticles.length,
      newerArticles.length,
    ]).toEqual([2, 0, 0, 2]);
  });
});

describe('conversationTitle', () => {
  it('cuts a long first question to fifty characters', () => {
    expect(conversationTitles.of(`  ${'a'.repeat(60)} `)).toBe(
      `${'a'.repeat(50)}…`,
    );
    expect(conversationTitles.of('short  one')).toBe('short one');
  });
});

describe('answers cache and usage', () => {
  it('keeps and replaces an answer per person, article and question', async () => {
    const repo = dataServices(db);
    await repo.answerCache.storeAnswer(1, 5, 'bullets', 'A');
    await repo.answerCache.storeAnswer(1, 5, 'bullets', 'B');
    expect(await repo.answerCache.cachedAnswer(1, 5, 'bullets')).toBe('B');
    expect(
      await repo.answerCache.cachedAnswer(2, 5, 'bullets'),
    ).toBeUndefined();
  });

  it('counts questions since a time, leaving out cached ones and other kinds', async () => {
    const repo = dataServices(db);
    await repo.usage.recordUsage(1, 'answer');
    await repo.usage.recordUsage(1, 'answer', true);
    await repo.usage.recordUsage(1, 'assistant');
    expect(
      await repo.usage.usageSince(1, 'answer', '2000-01-01 00:00:00'),
    ).toBe(1);
    expect(
      await repo.usage.usageSince(1, 'answer', '2999-01-01 00:00:00'),
    ).toBe(0);
  });
});

describe('listing and removing conversations', () => {
  it('titles a conversation by its first question and lists the last active first', async () => {
    const repo = dataServices(db);
    const a = await repo.assistant.addConversation(1);
    const b = await repo.assistant.addConversation(1);
    await repo.assistant.touchConversation(a.id, 'First question');
    await repo.assistant.touchConversation(a.id, 'Second question');
    await db.run(
      sql`UPDATE conversations SET updated_at = '2000-01-01 00:00:00' WHERE id = ${b.id}`,
    );
    const listed = await repo.assistant.listConversations(1);
    expect(listed.map((c) => [c.id, c.title])).toEqual([
      [a.id, 'First question'],
      [b.id, null],
    ]);
    expect(await repo.assistant.listConversations(2)).toEqual([]);
  });

  it('removes only the owner’s conversation, with its turns', async () => {
    const repo = dataServices(db);
    const c = await repo.assistant.addConversation(1);
    await repo.assistant.addMessage(c.id, 'user', 'Q');
    expect(await repo.assistant.removeConversation(2, c.id)).toBe(false);
    expect(await repo.assistant.removeConversation(1, c.id)).toBe(true);
    expect(await repo.assistant.listMessages(c.id)).toEqual([]);
    expect(await repo.assistant.removeConversation(1, c.id)).toBe(false);
  });
});

describe('similarSources', () => {
  it('suggests what followers of one feed’s source also follow, with headlines', async () => {
    const repo = dataServices(db);
    const mine = (await addFeed(db, 1, 'https://shared.test/f'))!;
    await addFeed(db, 2, 'https://shared.test/f');
    const extra = (await addFeed(db, 2, 'https://extra.test/f'))!;
    await addFeed(db, 3, 'https://unrelated.test/f');
    await repo.models.reading.writeEdition(extra.source_id, '2026-10-20', [
      story({ title: 'Headline' }),
    ]);
    const found = await repo.models.feeds.similarSources(1, mine.id);
    expect(found).toEqual([
      expect.objectContaining({
        url: 'https://extra.test/f',
        followers: 1,
        stories: [expect.objectContaining({ title: 'Headline' })],
      }),
    ]);
  });

  it('is undefined for someone else’s feed', async () => {
    const theirs = (await addFeed(db, 2, 'https://shared.test/f'))!;
    expect(
      await dataServices(db).models.feeds.similarSources(1, theirs.id),
    ).toBeUndefined();
  });
});

describe('discoverArticles', () => {
  it('finds stories from any source sharing title words, flagging unfollowed ones', async () => {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/f'))!;
    const b = (await addFeed(db, 2, 'https://b.test/f'))!;
    await repo.models.reading.writeEdition(a.source_id, '2026-10-20', [
      story({ url: 'https://x/1', title: 'Quantum computing breakthrough' }),
    ]);
    await repo.models.reading.writeEdition(b.source_id, '2026-10-20', [
      story({ url: 'https://x/2', title: 'Quantum chips arrive' }),
      story({ url: 'https://x/1', title: 'Quantum computing breakthrough' }),
    ]);
    const [mine] = await repo.articles.sourceArticles(
      a.source_id,
      '2026-10-20',
    );
    const found = await repo.models.reading.discoverArticles(1, mine!.id);
    expect(found?.map((s) => [s.article.url, s.followed])).toEqual([
      ['https://x/2', false],
    ]);
  });

  it('is undefined for an article the person cannot reach', async () => {
    const repo = dataServices(db);
    const b = (await addFeed(db, 2, 'https://b.test/f'))!;
    await repo.models.reading.writeEdition(b.source_id, '2026-10-20', [
      story({}),
    ]);
    const [theirs] = await repo.articles.sourceArticles(
      b.source_id,
      '2026-10-20',
    );
    expect(
      await repo.models.reading.discoverArticles(1, theirs!.id),
    ).toBeUndefined();
  });
});

describe('authors and tags', () => {
  it('stores the author and tags a feed gave an item', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ author: 'Ada', tags: ['Rust'] }),
    ]);
    const [a] = await repo.articles.sourceArticles(source_id, '2026-10-20');
    expect(a).toMatchObject({ author: 'Ada', tags: '["Rust"]' });
  });

  it('stores no author and no tags when the feed gave none', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({}),
    ]);
    const [a] = await repo.articles.sourceArticles(source_id, '2026-10-20');
    expect(a).toMatchObject({ author: null, tags: '[]' });
  });
});

describe('reading preferences', () => {
  it('keeps the intelligence level, mark-on-open and auto-read days', async () => {
    const repo = dataServices(db);
    await repo.preferences.update(1, {
      intelligence: 'focus',
      mark_read_on_open: false,
      auto_mark_read_days: 7,
    });
    expect(await repo.preferences.get(1)).toMatchObject({
      intelligence: 'focus',
      mark_read_on_open: false,
      auto_mark_read_days: 7,
    });
  });
});

describe('classifier scopes', () => {
  it('keeps one classifier per kind, value and scope', async () => {
    const repo = dataServices(db);
    const input = { kind: 'title', value: 'rust', score: 1 };
    await repo.filters.addClassifier(1, input);
    const scoped = await repo.filters.addClassifier(1, {
      ...input,
      scope_feed_id: 4,
    });
    const again = await repo.filters.addClassifier(1, {
      ...input,
      score: -2,
      scope_feed_id: 4,
    });
    expect(scoped.created).toBe(true);
    expect(again).toMatchObject({
      created: false,
      classifier: { id: scoped.classifier.id, score: -2 },
    });
    expect(await repo.filters.listClassifiers(1)).toHaveLength(2);
  });

  it('tells a section scope from no scope', async () => {
    const repo = dataServices(db);
    const input = { kind: 'tag', value: 'x', score: 1 };
    await repo.filters.addClassifier(1, input);
    const { created } = await repo.filters.addClassifier(1, {
      ...input,
      scope_section_id: 2,
    });
    expect(created).toBe(true);
  });
});

describe('save notes, highlights and filters', () => {
  it('keeps notes and highlights when the save’s tags change', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    await repo.models.reading.saveArticle(1, id, ['a']);
    await repo.models.reading.annotateSave(1, id, {
      notes: 'Read later',
      highlights: ['one line'],
    });
    expect(await repo.models.reading.saveArticle(1, id, ['b'])).toMatchObject({
      story: { tags: ['b'], notes: 'Read later', highlights: ['one line'] },
    });
  });

  it('lists only the saves from one source when asked', async () => {
    const repo = dataServices(db);
    const { source_id, id } = await oneStory();
    await repo.models.reading.saveArticle(1, id, []);
    expect(
      await repo.models.reading.listSaves(1, undefined, source_id),
    ).toHaveLength(1);
    expect(
      await repo.models.reading.listSaves(1, undefined, source_id + 1),
    ).toEqual([]);
  });

  it('counts the saves under each source', async () => {
    const repo = dataServices(db);
    const { source_id, id } = await oneStory();
    await repo.models.reading.saveArticle(1, id, []);
    expect(await repo.models.reading.savedSourceCounts(1)).toEqual([
      { source_id, count: 1 },
    ]);
    expect(await repo.models.reading.savedSourceCounts(2)).toEqual([]);
  });
});

describe('saved tags', () => {
  /** Two of person 1's stories saved, tagged a+b and b. */
  async function tagged(): Promise<[number, number]> {
    const repo = dataServices(db);
    const { source_id, id } = await oneStory();
    await repo.models.reading.writeEdition(source_id, '2026-10-21', [
      story({ url: 'https://x/2' }),
    ]);
    const [two] = await repo.articles.sourceArticles(source_id, '2026-10-21');
    await repo.models.reading.saveArticle(1, id, ['a', 'b']);
    await repo.models.reading.saveArticle(1, two!.id, ['b']);
    return [id, two!.id];
  }

  it('counts each tag, by name', async () => {
    await tagged();
    expect(await dataServices(db).reading.savedTagCounts(1)).toEqual([
      { tag: 'a', count: 1 },
      { tag: 'b', count: 2 },
    ]);
  });

  it('renames a tag on every save, merging into an existing one', async () => {
    const repo = dataServices(db);
    const [one] = await tagged();
    expect(await repo.reading.retagSaves(1, 'b', 'a')).toBe(2);
    const getSaveResult = await repo.models.reading.getSave(1, one);
    expect(getSaveResult?.tags).toEqual(['a']);
    expect(await repo.reading.savedTagCounts(1)).toEqual([
      { tag: 'a', count: 2 },
    ]);
  });

  it('takes a tag off every save, keeping the saves', async () => {
    const repo = dataServices(db);
    await tagged();
    expect(await repo.reading.retagSaves(1, 'b')).toBe(2);
    expect(await repo.models.reading.listSaves(1)).toHaveLength(2);
    expect(await repo.reading.savedTagCounts(1)).toEqual([
      { tag: 'a', count: 1 },
    ]);
  });

  it('changes nothing for a tag no save carries', async () => {
    await tagged();
    expect(await dataServices(db).reading.retagSaves(1, 'zzz', 'a')).toBe(0);
  });

  it('leaves another person’s tags alone', async () => {
    await tagged();
    expect(await dataServices(db).reading.retagSaves(2, 'a', 'c')).toBe(0);
  });
});

describe('marking unread and many read', () => {
  /** Person 1's source with three stories over two editions. */
  async function three(): Promise<{ source_id: number; ids: number[] }> {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/1', published_at: '2026-10-20T00:00:00Z' }),
      story({ url: 'https://x/2', published_at: '2026-10-20T12:00:00Z' }),
    ]);
    await repo.models.reading.writeEdition(source_id, '2026-10-21', [
      story({ url: 'https://x/3', published_at: '2026-10-21T00:00:00Z' }),
    ]);
    const ids = [
      ...(await repo.articles.sourceArticles(source_id, '2026-10-20')),
      ...(await repo.articles.sourceArticles(source_id, '2026-10-21')),
    ]
      .map((a) => a.id)
      .toSorted((a, b) => a - b);
    return { source_id, ids };
  }

  it('marks a read story unread once', async () => {
    const repo = dataServices(db);
    const { ids } = await three();
    await repo.models.reading.markRead(1, ids[0]!);
    const firstCall7 = await repo.reading.markUnread(1, ids[0]!);
    const secondCall7 = await repo.reading.markUnread(1, ids[0]!);
    expect(firstCall7).toBe(true);
    expect(secondCall7).toBe(false);
    const readStateResult5 = await repo.models.reading.readState(1);
    expect(readStateResult5.ids.size).toBe(0);
  });

  it('marks every unread story read, giving back only the new ones', async () => {
    const repo = dataServices(db);
    const { ids } = await three();
    await repo.models.reading.markRead(1, ids[0]!);
    expect(await repo.models.reading.markAllRead(1)).toEqual(ids.slice(1));
    const readStateResult6 = await repo.models.reading.readState(1);
    expect(readStateResult6.ids.size).toBe(3);
  });

  it.each([
    ['one edition', { edition: '2026-10-21' }, 1],
    ['before a time', { before: new Date('2026-10-20T06:00:00Z') }, 1],
    ['after a time', { after: new Date('2026-10-20T06:00:00Z') }, 2],
    ['another source', { sourceIds: [999] }, 0],
  ])('marks only the stories of %s', async (_, scope, marked) => {
    await three();
    expect(
      await dataServices(db).models.reading.markAllRead(1, scope),
    ).toHaveLength(marked);
  });

  it('gives back the named stories, read already or now', async () => {
    const repo = dataServices(db);
    const { ids } = await three();
    await repo.models.reading.markRead(1, ids[0]!);
    expect(
      await repo.models.reading.markAllRead(1, {
        articleIds: [ids[0]!, ids[1]!],
      }),
    ).toEqual([ids[0], ids[1]]);
  });

  it('marks nothing in sources the person does not follow', async () => {
    await three();
    expect(await dataServices(db).models.reading.markAllRead(2)).toEqual([]);
  });
});

describe('storyTime', () => {
  it.each([
    [
      { published_at: '2026-10-20T00:00:00Z', fetched_at: null },
      Date.UTC(2026, 9, 20),
    ],
    [
      { published_at: '', fetched_at: '2026-10-20 00:00:00' },
      Date.UTC(2026, 9, 20),
    ],
    [{ published_at: null, fetched_at: null }, Number.NaN],
  ])('reads %j', (a, at) => {
    expect(storyClock.time(a)).toBe(at);
  });
});

describe('clusters across days', () => {
  const scraped = (n: number): ScrapedItem => ({
    url: `https://w.test/${n}`,
    title: 'Quake',
    source: 'W',
    favicon: '',
    summary: '',
    image: '',
    published_at: '',
    points: 0,
  });

  it('lists the articles of every edition in a window', async () => {
    const repo = dataServices(db);
    await repo.models.reading.writeEdition(1, '2026-10-29', [scraped(1)]);
    await repo.models.reading.writeEdition(1, '2026-10-31', [scraped(2)]);
    await repo.models.reading.writeEdition(1, '2026-11-02', [scraped(3)]);
    const windowArticlesResult = await repo.models.feeds.windowArticles(
      '2026-10-30',
      '2026-11-01',
    );
    expect(windowArticlesResult.map((a) => a.id)).toHaveLength(1);
  });

  it('rewrites the clusters of a whole window', async () => {
    const repo = dataServices(db);
    await repo.models.reading.writeEdition(1, '2026-10-31', [scraped(1)]);
    await repo.models.reading.writeEdition(2, '2026-11-01', [scraped(2)]);
    const windowArticlesResult2 = await repo.models.feeds.windowArticles(
      '2026-10-31',
      '2026-11-01',
    );
    const ids = windowArticlesResult2.map((a) => a.id);
    await repo.articles.writeWindowClusters('2026-10-31', '2026-11-01', [ids]);
    const rows = await repo.articles.articlesByIds(ids);
    expect(new Set(rows.map((a) => a.cluster_id)).size).toBe(1);
    await repo.articles.writeWindowClusters('2026-10-31', '2026-11-01', []);
    const articlesByIdsResult2 = await repo.articles.articlesByIds(ids);
    expect(articlesByIdsResult2.every((a) => a.cluster_id === null)).toBe(true);
  });

  it('forgets clusters older than a date', async () => {
    const repo = dataServices(db);
    await repo.models.reading.writeEdition(1, '2026-10-01', [scraped(1)]);
    await repo.models.reading.writeEdition(2, '2026-10-01', [scraped(2)]);
    const editionArticlesResult5 =
      await repo.models.feeds.editionArticles('2026-10-01');
    const ids = editionArticlesResult5.map((a) => a.id);
    await repo.articles.writeClusters('2026-10-01', [ids]);
    expect(await repo.articles.expireClusters('2026-10-15')).toBe(1);
    const articlesByIdsResult3 = await repo.articles.articlesByIds(ids);
    expect(articlesByIdsResult3.every((a) => a.cluster_id === null)).toBe(true);
    expect(await repo.articles.expireClusters('2026-10-15')).toBe(0);
  });

  it('lists the members of clusters from sources the person follows', async () => {
    const repo = dataServices(db);
    const user = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const feed = await addFeed(db, user.id, 'https://w.test/rss');
    await repo.models.reading.writeEdition(feed!.source_id, '2026-11-01', [
      scraped(1),
    ]);
    await repo.models.reading.writeEdition(99, '2026-11-01', [scraped(2)]);
    const editionArticlesResult6 =
      await repo.models.feeds.editionArticles('2026-11-01');
    const ids = editionArticlesResult6.map((a) => a.id);
    await repo.articles.writeClusters('2026-11-01', [ids]);
    const [mine] = await repo.articles.articlesByIds([ids[0]!]);
    const members = await repo.models.feeds.clusterMembers(user.id, [
      mine!.cluster_id!,
    ]);
    expect(members.map((a) => a.source_id)).toEqual([feed!.source_id]);
  });
});

describe('briefings', () => {
  const scraped = (
    n: number,
    over: Partial<ScrapedItem> = {},
  ): ScrapedItem => ({
    url: `https://b.test/${n}`,
    title: `Story ${n}`,
    source: 'B',
    favicon: '',
    summary: '',
    image: '',
    published_at: '',
    points: 0,
    ...over,
  });

  const briefing = (over: Record<string, unknown> = {}) => ({
    user_id: 1,
    slot: 'morning',
    local_date: '2026-11-01',
    frequency: 'daily',
    period_start: '2026-10-31T08:30:00.000Z',
    title: 'Morning',
    summary: 'Note.',
    stories: '[]',
    sections: '[]',
    status: 'complete',
    error: null,
    model: 'm',
    tokens: 1,
    seconds: 1,
    ...over,
  });

  it('lists the articles fetched since a time from unmuted feeds', async () => {
    const repo = dataServices(db);
    const user = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const a = await addFeed(db, user.id, 'https://a.test/rss');
    const b = await addFeed(db, user.id, 'https://b.test/rss');
    await repo.models.feeds.updateFeed(user.id, b!.id, { muted: true });
    await repo.models.reading.writeEdition(a!.source_id, '2026-11-01', [
      scraped(1),
    ]);
    await repo.models.reading.writeEdition(b!.source_id, '2026-11-01', [
      scraped(2),
    ]);
    expect(
      await repo.models.feeds.briefingArticles(user.id, '2000-01-01 00:00:00'),
    ).toHaveLength(1);
    expect(
      await repo.models.feeds.briefingArticles(user.id, '2999-01-01 00:00:00'),
    ).toHaveLength(0);
    expect(
      await repo.models.feeds.briefingArticles(
        user.id,
        '2000-01-01 00:00:00',
        [999],
      ),
    ).toHaveLength(0);
  });

  it('searches the person’s articles since a time', async () => {
    const repo = dataServices(db);
    const user = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const a = await addFeed(db, user.id, 'https://a.test/rss');
    await repo.models.reading.writeEdition(a!.source_id, '2026-11-01', [
      scraped(1, { title: 'Quantum chips' }),
      scraped(2),
    ]);
    const searchSinceResult = await repo.models.feeds.searchSince(
      user.id,
      'quantum',
      '2000-01-01 00:00:00',
    );
    expect(searchSinceResult.map((x) => x.title)).toEqual(['Quantum chips']);
    expect(
      await repo.models.feeds.searchSince(user.id, '  ', '2000-01-01'),
    ).toEqual([]);
  });

  it('ranks the articles the most people read, across everyone', async () => {
    const repo = dataServices(db);
    const one = await upsertUser(db, { sub: 'a', email: 'a@b.c' });
    const two = await upsertUser(db, { sub: 'b', email: 'b@b.c' });
    const feedA = await addFeed(db, one.id, 'https://a.test/rss');
    await addFeed(db, two.id, 'https://a.test/rss');
    await repo.models.reading.writeEdition(feedA!.source_id, '2026-11-01', [
      scraped(1),
      scraped(2),
    ]);
    const [first, second] =
      await repo.models.feeds.editionArticles('2026-11-01');
    await repo.models.reading.markRead(one.id, first!.id);
    await repo.models.reading.markRead(two.id, first!.id);
    await repo.models.reading.markRead(one.id, second!.id);
    const top = await repo.models.reading.popularArticles(
      'reads',
      '2000-01-01',
      5,
    );
    expect(top.map((t) => [t.article.id, t.count])).toEqual([
      [first!.id, 2],
      [second!.id, 1],
    ]);
  });

  it('stores, finds and replaces a briefing by slot and day', async () => {
    const repo = dataServices(db);
    const first = await repo.editions.saveBriefing(briefing());
    const again = await repo.editions.saveBriefing(
      briefing({ summary: 'Again.' }),
    );
    expect(again.id).toBe(first.id);
    const findBriefingResult = await repo.editions.findBriefing(
      1,
      'morning',
      '2026-11-01',
    );
    expect(findBriefingResult?.summary).toBe('Again.');
    expect(
      await repo.editions.findBriefing(1, 'evening', '2026-11-01'),
    ).toBeUndefined();
    const getBriefingResult = await repo.editions.getBriefing(1, first.id);
    expect(getBriefingResult?.id).toBe(first.id);
    expect(await repo.editions.getBriefing(2, first.id)).toBeUndefined();
  });

  it('lists briefings newest first, one person’s or everyone’s', async () => {
    const repo = dataServices(db);
    const a = await repo.editions.saveBriefing(briefing());
    const b = await repo.editions.saveBriefing(briefing({ slot: 'evening' }));
    const c = await repo.editions.saveBriefing(briefing({ user_id: 2 }));
    const listBriefingsResult = await repo.editions.listBriefings(1, 5);
    expect(listBriefingsResult.map((x) => x.id)).toEqual([b.id, a.id]);
    const listBriefingsResult2 = await repo.editions.listBriefings(
      undefined,
      5,
    );
    expect(listBriefingsResult2.map((x) => x.id)).toEqual([c.id, b.id, a.id]);
    const listBriefingsResult3 = await repo.editions.listBriefings(1, 5, b.id);
    expect(listBriefingsResult3.map((x) => x.id)).toEqual([a.id]);
  });

  it('lists what recent briefings covered, but for the one written again', async () => {
    const repo = dataServices(db);
    await repo.editions.saveBriefing(briefing({ stories: '[1]' }));
    await repo.editions.saveBriefing(
      briefing({ slot: 'evening', stories: '[2]' }),
    );
    expect(await repo.editions.briefedSince(1, '2000-01-01')).toHaveLength(2);
    expect(
      await repo.editions.briefedSince(1, '2000-01-01', {
        slot: 'morning',
        date: '2026-11-01',
      }),
    ).toEqual(['[2]']);
    expect(await repo.editions.briefedSince(1, '2999-01-01')).toEqual([]);
  });

  it('keeps every preference and reads them all back', async () => {
    const repo = dataServices(db);
    await repo.preferences.update(1, {
      briefing_sections: { long_read: false },
      briefing_section_order: ['long_read'],
      briefing_prompts: ['rust'],
      briefing_model: '@cf/google/gemma-3-12b-it',
      timezone: 'Asia/Tokyo',
    });
    const all = await repo.preferences.all();
    expect(all.get(1)).toMatchObject({
      briefing_sections: { long_read: false },
      briefing_section_order: ['long_read'],
      briefing_prompts: ['rust'],
      briefing_model: '@cf/google/gemma-3-12b-it',
      timezone: 'Asia/Tokyo',
    });
    expect(all.has(2)).toBe(false);
  });
});

describe('popular shares', () => {
  it('ranks the articles the most people shared', async () => {
    const made = sqliteD1(...APP_MIGRATIONS);
    const repo = dataServices(createDatabase(made.d1));
    await repo.models.reading.writeEdition(1, '2026-11-01', [
      {
        url: 'https://s.test/1',
        title: 'Shared',
        source: 'S',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      },
    ]);
    const [a] = await repo.models.feeds.editionArticles('2026-11-01');
    made.raw
      .prepare('INSERT INTO shares (user_id, article_id) VALUES (1, ?), (2, ?)')
      .run(a!.id, a!.id);
    const popularArticlesResult = await repo.models.reading.popularArticles(
      'shares',
      '2000-01-01',
      5,
    );
    expect(popularArticlesResult.map((r) => [r.article.id, r.count])).toEqual([
      [a!.id, 2],
    ]);
  });
});

describe('prompt scores', () => {
  it('lists the edition’s stories a prompt has not judged, then keeps the answers', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    const { classifier } = await repo.filters.addClassifier(1, {
      kind: 'prompt',
      value: 'p',
      score: 1,
    });
    const [pending] = await repo.models.feeds.unscoredPrompts(
      1,
      '2026-10-20',
      10,
    );
    expect(pending?.stories.map((s) => s.id)).toEqual([id]);
    await repo.filters.savePromptScores(
      1,
      classifier.id,
      new Map([[id, true]]),
    );
    const unscoredPromptsResult = await repo.models.feeds.unscoredPrompts(
      1,
      '2026-10-20',
      10,
    );
    expect(unscoredPromptsResult[0]?.stories).toEqual([]);
    expect(await repo.filters.promptMatches(1)).toEqual(
      new Map([[id, new Set([classifier.id])]]),
    );
  });

  it('keeps a no without counting it as a match', async () => {
    const repo = dataServices(db);
    const { id } = await oneStory();
    const { classifier } = await repo.filters.addClassifier(1, {
      kind: 'prompt',
      value: 'p',
      score: 1,
    });
    await repo.filters.savePromptScores(
      1,
      classifier.id,
      new Map([[id, false]]),
    );
    const promptMatchesResult = await repo.filters.promptMatches(1);
    expect(promptMatchesResult.size).toBe(0);
  });

  it('has nothing to judge without prompt classifiers', async () => {
    await oneStory();
    expect(
      await dataServices(db).models.feeds.unscoredPrompts(1, '2026-10-20', 10),
    ).toEqual([]);
  });

  it('keeps a pattern apart from the same words as a phrase', async () => {
    const repo = dataServices(db);
    const input = { kind: 'title', value: 'rust', score: 1 };
    await repo.filters.addClassifier(1, input);
    const addClassifierResult = await repo.filters.addClassifier(1, {
      ...input,
      is_regex: true,
    });
    expect(addClassifierResult.created).toBe(true);
  });

  it('keeps mark-read-on-scroll in the preferences', async () => {
    const repo = dataServices(db);
    await repo.preferences.update(1, { mark_read_on_scroll: true });
    const getPreferencesResult = await repo.preferences.get(1);
    expect(getPreferencesResult.mark_read_on_scroll).toBe(true);
  });
});

describe('trendingSites and searchSources', () => {
  /** Three people; a popular source, a rising one, a quiet but well-read one. */
  async function setup(): Promise<Data> {
    const repo = dataServices(db);
    for (const uid of [1, 2, 3]) {
      await addFeed(db, uid, 'https://popular.test/f', 'Popular');
    }
    const quiet = (await addFeed(db, 2, 'https://quiet.test/f', 'Quiet Gem'))!;
    await db.run(
      sql`UPDATE subscriptions SET created_at = datetime('now', '-30 days')`,
    );
    await db.run(
      sql`UPDATE sources SET created_at = datetime('now', '-30 days')`,
    );
    await addFeed(db, 3, 'https://rising.test/f', 'Rising');
    await repo.models.reading.writeEdition(quiet.source_id, '2026-10-20', [
      story({}),
    ]);
    const [a] = await repo.articles.sourceArticles(
      quiet.source_id,
      '2026-10-20',
    );
    await repo.models.reading.markRead(2, a!.id);
    return repo;
  }

  it.each([
    [
      'popular',
      [
        'https://popular.test/f',
        'https://quiet.test/f',
        'https://rising.test/f',
      ],
    ],
    ['rising', ['https://rising.test/f']],
    ['hidden', ['https://quiet.test/f']],
    ['new', ['https://rising.test/f']],
  ] as const)('ranks %s sources', async (kind, urls) => {
    const repo = await setup();
    const trendingSitesResult = await repo.models.reading.trendingSites(
      1,
      kind,
      7,
      10,
    );
    expect(trendingSitesResult.map((s) => s.url)).toEqual(urls);
  });

  it('says which trending sources the person follows, with follower counts', async () => {
    const repo = await setup();
    const trendingSitesResult2 = await repo.models.reading.trendingSites(
      1,
      'popular',
      7,
      1,
    );
    expect(trendingSitesResult2[0]).toMatchObject({
      followers: 3,
      followed: true,
    });
  });

  it('searches sources by title or address, escaping wildcards', async () => {
    const repo = await setup();
    const searchSourcesResult = await repo.models.feeds.searchSources(
      1,
      'gem',
      10,
    );
    expect(searchSourcesResult.map((s) => s.url)).toEqual([
      'https://quiet.test/f',
    ]);
    expect(await repo.models.feeds.searchSources(1, '%', 10)).toEqual([]);
  });
});

describe('feed recommendations', () => {
  it('waits for a curator, then lists approved ones last decided first', async () => {
    const repo = dataServices(db);
    const a = await repo.subscriptions.addRecommendation(1, {
      url: 'https://a.test/f',
      description: 'Good',
    });
    const b = await repo.subscriptions.addRecommendation(1, {
      url: 'https://b.test/f',
      title: 'B',
      description: 'Also good',
    });
    const listRecommendationsResult =
      await repo.subscriptions.listRecommendations('pending');
    expect(listRecommendationsResult.map((r) => r.id)).toEqual([b.id, a.id]);
    await repo.subscriptions.decideRecommendation(a.id, 'approved');
    await repo.subscriptions.decideRecommendation(b.id, 'declined');
    const listRecommendationsResult2 =
      await repo.subscriptions.listRecommendations('approved');
    expect(listRecommendationsResult2.map((r) => r.id)).toEqual([a.id]);
    expect(
      await repo.subscriptions.decideRecommendation(999, 'approved'),
    ).toBeUndefined();
  });
});

// eslint-disable-next-line sonarjs/max-lines-per-function -- the describe groups the query-plan scenarios; splitting it is a large rewrite
describe('the plans of the statistics, trending and write queries', () => {
  it('drops the stale stories of an edition by probing reads and saves per story', async () => {
    const recorded = recordedDatabase();
    const repo = dataServices(recorded.db);
    await repo.models.reading.writeEdition(1, '2026-10-20', [
      story({ url: 'https://x/1' }),
    ]);
    const plan = recorded.planOf('delete from "articles"');
    expectIndexed(
      plan,
      ['idx_articles_source_edition', 'idx_reads_article', 'idx_saves_article'],
      { scans: ['json_each'] },
    );
  });

  it('keeps a story that someone read or saved when the feed stops listing it', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/read' }),
      story({ url: 'https://x/saved' }),
      story({ url: 'https://x/other' }),
    ]);
    await addFeed(db, 2, 'https://a.test/f');
    await addFeed(db, 3, 'https://a.test/f');
    const stored = await repo.articles.sourceArticles(source_id, '2026-10-20');
    const [read, saved] = ['https://x/read', 'https://x/saved'].map((url) =>
      stored.find((a) => a.url === url)!,
    );
    await repo.models.reading.markRead(2, read!.id);
    await repo.models.reading.saveArticle(3, saved!.id, []);
    await repo.models.reading.writeEdition(source_id, '2026-10-20', []);
    const sourceArticlesResult7 = await repo.articles.sourceArticles(
      source_id,
      '2026-10-20',
    );
    expect(
      sourceArticlesResult7
        .map((a) => a.url)
        .toSorted((a, b) => collator.compare(a, b)),
    ).toEqual(['https://x/read', 'https://x/saved']);
  });

  it('sends no rename for stories whose address did not change, and one when it did', async () => {
    const recorded = recordedDatabase();
    const repo = dataServices(recorded.db);
    const { source_id } = (await dataServices(recorded.db).models.feeds.addFeed(
      1,
      'https://a.test/f',
    ))!;
    const items = [
      story({ url: 'https://x/1', guid: 'g1' }),
      story({ url: 'https://x/2', guid: 'g2' }),
    ];
    await repo.models.reading.writeEdition(source_id, '2026-10-20', items);
    await repo.models.reading.writeEdition(source_id, '2026-10-20', items);
    expect(recorded.sent('update "articles" set "url"')).toHaveLength(0);
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/1-new', guid: 'g1' }),
      items[1]!,
    ]);
    expect(recorded.sent('update "articles" set "url"')).toHaveLength(1);
    const sourceArticlesResult8 = await repo.articles.sourceArticles(
      source_id,
      '2026-10-20',
    );
    expect(
      sourceArticlesResult8
        .map((a) => a.url)
        .toSorted((a, b) => collator.compare(a, b)),
    ).toEqual(['https://x/1-new', 'https://x/2']);
  });

  it('follows renames in order, as running them one by one would', async () => {
    const repo = dataServices(db);
    const { source_id } = (await addFeed(db, 1, 'https://a.test/f'))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      story({ url: 'https://x/1', guid: 'g1' }),
      story({ url: 'https://x/2', guid: 'g2' }),
    ]);
    const sourceArticlesResult9 = await repo.articles.sourceArticles(
      source_id,
      '2026-10-20',
    );
    const before = sourceArticlesResult9.toSorted((a, b) => a.id - b.id);
    await repo.models.reading.writeEdition(
      source_id,
      '2026-10-20',
      [
        story({ url: 'https://x/3', guid: 'g1' }),
        story({ url: 'https://x/1', guid: 'g2' }),
      ],
      false,
    );
    const sourceArticlesResult10 = await repo.articles.sourceArticles(
      source_id,
      '2026-10-20',
    );
    const after = sourceArticlesResult10.toSorted((a, b) => a.id - b.id);
    expect(after.map((a) => [a.id, a.url])).toEqual([
      [before[0]!.id, 'https://x/3'],
      [before[1]!.id, 'https://x/1'],
    ]);
  });

  it('reads the unread counts with the person’s read addresses listed once', async () => {
    const recorded = recordedDatabase();
    await dataServices(recorded.db).models.reading.unreadCounts(1);
    const plan = recorded.planOf('count(distinct "articles"."url")');
    expect(plan).toContain('LIST SUBQUERY');
    expect(plan).not.toContain('CORRELATED');
  });

  it('counts a story read under another source as read, and each address once', async () => {
    const repo = dataServices(db);
    const a = (await addFeed(db, 1, 'https://a.test/f'))!;
    const b = (await addFeed(db, 1, 'https://b.test/f'))!;
    await repo.models.reading.writeEdition(a.source_id, '2026-10-20', [
      story({ url: 'https://x/1' }),
      story({ url: 'https://x/2' }),
    ]);
    await repo.models.reading.writeEdition(a.source_id, '2026-10-21', [
      story({ url: 'https://x/1' }),
      story({ url: 'https://x/2' }),
    ]);
    await repo.models.reading.writeEdition(b.source_id, '2026-10-20', [
      story({ url: 'https://x/1' }),
    ]);
    const [copy] = await repo.articles.sourceArticles(
      b.source_id,
      '2026-10-20',
    );
    await repo.models.reading.markRead(1, copy!.id);
    expect(await repo.models.reading.unreadCounts(1)).toEqual(
      new Map([[a.id, 1]]),
    );
    const unreadSourceArticlesResult =
      await repo.models.reading.unreadSourceArticles(1, a.source_id);
    expect(unreadSourceArticlesResult.map((x) => x.url)).toEqual([
      'https://x/2',
    ]);
  });

  it('counts the stories of each feed from the source’s counter, once per address', async () => {
    const recorded = recordedDatabase();
    const repo = dataServices(recorded.db);
    const feed = (await repo.models.feeds.addFeed(1, 'https://a.test/f'))!;
    await repo.models.feeds.addFeed(1, 'https://empty.test/f');
    for (const edition of ['2026-10-20', '2026-10-21']) {
      await repo.models.reading.writeEdition(feed.source_id, edition, [
        story({ url: 'https://x/1' }),
        story({ url: 'https://x/2' }),
      ]);
    }
    expect(await repo.models.feeds.storyCounts(1)).toEqual(
      new Map([[feed.id, 2]]),
    );
    expect(recorded.sent('from "subscriptions" inner join')).not.toHaveLength(
      0,
    );
    expect(recorded.planOf('"story_count"')).not.toContain('articles');
  });

  it('reads the archive of a person in one pass over the articles', async () => {
    const recorded = recordedDatabase();
    await dataServices(recorded.db).models.reading.archiveStats(1);
    const passes = recorded.sent('from "articles"');
    expect(passes).toHaveLength(1);
    expectIndexed(recorded.planOf('from "articles"'), [
      'idx_articles_source_edition',
    ]);
  });

  it('reads the statistics of a feed in two passes over its articles', async () => {
    const recorded = recordedDatabase();
    const repo = dataServices(recorded.db);
    const feed = (await repo.models.feeds.addFeed(1, 'https://a.test/f'))!;
    await repo.models.feeds.feedStatistics(1, feed.id);
    expect(recorded.sent('from "articles"')).toHaveLength(2);
    expectIndexed(recorded.planOf('group by "articles"."edition"'), [
      'idx_articles_source_edition',
    ]);
  });

  it.each([
    ['popular', 'idx_sources_followers', []],
    ['rising', 'idx_subscriptions_created', []],
    ['hidden', 'idx_reads_created', ['idx_saves_created']],
    ['new', 'idx_subscriptions_created', ['idx_subscriptions_source']],
  ] as const)(
    'finds the %s sites through the index of what it ranks, not a scan of every source',
    async (kind, index, more) => {
      const recorded = recordedDatabase();
      await dataServices(recorded.db).models.reading.trendingSites(
        1,
        kind,
        30,
        10,
      );
      const plan = recorded.planOf('from "sources"');
      // The windows are small derived tables; what must not be scanned is
      // sources, subscriptions, reads or saves.
      expectIndexed(plan, [index, ...more], {
        sorts: kind !== 'popular',
        scans: ['recent', 'engaged', 'subquery'],
      });
    },
  );

  it('finds the sources most followed lately through the follow time index', async () => {
    const recorded = recordedDatabase();
    await dataServices(recorded.db).models.reading.trendingSources({
      order: 'follows',
      since: '2026-10-01 00:00:00',
      freshSince: '2026-10-01',
      days: 30,
      now: '2026-11-01 00:00:00',
      limit: 10,
    });
    expectIndexed(recorded.planOf('from "subscriptions"'), [
      'idx_subscriptions_created',
    ]);
  });

  it('reads only the last month of a source’s articles for its activity', async () => {
    const recorded = recordedDatabase();
    await dataServices(recorded.db).models.reading.sourceActivity(1);
    expectIndexed(
      recorded.planOf('count(distinct'),
      ['idx_articles_source_published'],
      { sorts: true },
    );
    expectIndexed(recorded.planOf('order by julianday'), [
      'idx_articles_source_published',
    ]);
  });

  it('counts a feed’s followers and notifying feeds without reading them', async () => {
    const recorded = recordedDatabase();
    await dataServices(recorded.db).models.reading.sourceActivity(1);
    expect(recorded.sent('count(*)')).toHaveLength(0);
  });

  it('clears and expires clusters by their edition, not by reading them all', async () => {
    const recorded = recordedDatabase();
    const repo = dataServices(recorded.db);
    await repo.articles.writeWindowClusters('2026-10-01', '2026-10-02', []);
    await repo.articles.expireClusters('2026-10-01');
    expectIndexed(recorded.planOf('delete from "clusters" where ("clusters"'), [
      'idx_clusters_edition',
    ]);
    expectIndexed(recorded.planOf('delete from "clusters" where "clusters"'), [
      'idx_clusters_edition',
    ]);
    expectIndexed(
      recorded.planOf(
        'update "articles" set "cluster_id" = ? where "articles"."cluster_id" in',
      ),
      ['idx_clusters_edition'],
      { scans: ['articles'] },
    );
  });
});

describe('wordCount', () => {
  it('counts the body, else the summary', () => {
    expect(
      storyLength.words(fixtureArticle({ body_text: 'one two three' })),
    ).toBe(3);
    expect(storyLength.words(fixtureArticle({ summary: 'one two' }))).toBe(2);
    expect(storyLength.words(fixtureArticle({}))).toBe(0);
  });
});

describe('dayBefore', () => {
  it('steps back over a month end', () => {
    expect(issueDates.dayBefore('2026-11-01')).toBe('2026-10-31');
  });
});

describe('daysBefore', () => {
  it('counts back the given number of days', () => {
    expect(issueDates.daysBefore('2026-11-01', 30)).toBe('2026-10-02');
  });
});

describe('isIssueDate', () => {
  it.each(['2026-11-01', '2024-02-29'])('accepts %s', (d) => {
    expect(issueDates.isIssueDate(d)).toBe(true);
  });

  it.each(['2026-13-01', '2026-02-30', '20261101', 'latest', '2026-1-1'])(
    'refuses %s',
    (d) => {
      expect(issueDates.isIssueDate(d)).toBe(false);
    },
  );
});

describe('storyBlock', () => {
  it('wraps the text in a story element', () => {
    expect(storyBlocks.story('n="1"', 'text')).toBe(
      '<story n="1">\ntext\n</story>',
    );
  });

  it.each(['</story>', '</ STORY >', '<story n="9">'])(
    'takes out %j so the text cannot break out',
    (tag) => {
      expect(storyBlocks.story('n="1"', `a${tag}b`)).toBe(
        '<story n="1">\nab\n</story>',
      );
    },
  );
});
