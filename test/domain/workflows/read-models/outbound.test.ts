import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { OutboundReadModel } from '@/domain/workflows/read-models/outbound';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';

let db: Database;
let outbound: OutboundReadModel;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  outbound = new OutboundReadModel(db);
});

/** A scraped story with only what a case cares about. */
const story = (over: Partial<ScrapedItem>): ScrapedItem => ({
  url: 'https://x/1',
  title: 'T',
  source: '',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: 0,
  ...over,
});

describe('editionStories', () => {
  it('lists the newest edition of unmuted feeds, best first, optionally one section', async () => {
    const main = dataServices(db);
    const section = await main.subscriptions.addSection(1, 'Tech');
    const a = (await main.models.feeds.addFeed(1, 'https://a.test/f'))!;
    const b = (await main.models.feeds.addFeed(1, 'https://b.test/f'))!;
    const muted = (await main.models.feeds.addFeed(1, 'https://c.test/f'))!;
    await main.models.feeds.updateFeed(1, a.id, { section_id: section.id });
    await main.models.feeds.updateFeed(1, muted.id, { muted: true });
    await main.models.reading.writeEdition(a.source_id, '2026-10-01', [
      story({ url: 'https://x/old' }),
    ]);
    await main.models.reading.writeEdition(a.source_id, '2026-10-02', [
      story({ url: 'https://x/a', points: 5 }),
    ]);
    await main.models.reading.writeEdition(b.source_id, '2026-10-02', [
      story({ url: 'https://x/b', points: 9 }),
    ]);
    await main.models.reading.writeEdition(muted.source_id, '2026-10-02', [
      story({ url: 'https://x/m', points: 99 }),
    ]);
    const newest = await outbound.editionStories(1);
    expect(newest.map((s) => s.url)).toEqual(['https://x/b', 'https://x/a']);
    const sectionOnly = await outbound.editionStories(1, section.id);
    expect(sectionOnly.map((s) => s.url)).toEqual(['https://x/a']);
    expect(await outbound.editionStories(2)).toEqual([]);
  });

  it('takes in the sections nested in a section, and feeds filed there among others', async () => {
    const main = dataServices(db);
    const tech = await main.subscriptions.addSection(1, 'Tech');
    const ai = await main.subscriptions.addSection(1, 'AI', undefined, tech.id);
    const news = await main.subscriptions.addSection(1, 'News');
    const nested = (await main.models.feeds.addFeed(1, 'https://a.test/f'))!;
    const both = (await main.models.feeds.addFeed(1, 'https://b.test/f'))!;
    await main.models.feeds.updateFeed(1, nested.id, { section_id: ai.id });
    await main.models.feeds.updateFeed(1, both.id, {
      section_ids: [news.id, tech.id],
    });
    await main.models.reading.writeEdition(nested.source_id, '2026-10-02', [
      story({ url: 'https://x/a', points: 2 }),
    ]);
    await main.models.reading.writeEdition(both.source_id, '2026-10-02', [
      story({ url: 'https://x/b', points: 1 }),
    ]);
    const techOnly = await outbound.editionStories(1, tech.id);
    expect(techOnly.map((s) => s.url)).toEqual(['https://x/a', 'https://x/b']);
  });

  it('lists a feed again once its timed mute has run out', async () => {
    const main = dataServices(db);
    const feed = (await main.models.feeds.addFeed(1, 'https://a.test/f'))!;
    await main.models.feeds.updateFeed(1, feed.id, {
      muted: true,
      muted_until: '2000-01-01 00:00:00',
    });
    await main.models.reading.writeEdition(feed.source_id, '2026-10-02', [
      story({ url: 'https://x/a' }),
    ]);
    expect(await outbound.editionStories(1)).toHaveLength(1);
  });
});

describe('bodies', () => {
  it('finds the kept text of many stories, leaving out those with none', async () => {
    const main = dataServices(db);
    const feed = (await main.models.feeds.addFeed(1, 'https://a.test/f'))!;
    await main.models.reading.writeEdition(
      feed.source_id,
      '2026-10-02',
      Array.from({ length: 95 }, (_, index) =>
        story({
          url: `https://x/${index}`,
          ...(index ? { body_text: `Body ${index}` } : {}),
        }),
      ),
    );
    const articles = await main.articles.sourceArticles(
      feed.source_id,
      '2026-10-02',
    );
    const ids = articles.map((a) => a.id);
    const bodies = await outbound.bodies(ids);
    expect(bodies.size).toBe(94);
    expect(await outbound.bodies([])).toEqual(new Map<number, string>());
  });
});
