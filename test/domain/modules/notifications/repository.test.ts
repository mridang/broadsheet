import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import {
  NotificationsRepository,
  NotificationsService,
} from '@/domain/modules/notifications';
import { NotificationsReadModel } from '@/domain/workflows/read-models/notifications';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { expectIndexed, recordedDatabase } from '../../../helpers/db/plan';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';

const THE_PLANS_OF_THE_PATTERN = /LIST SUBQUERY/u;

let db: Database;
let raw: ReturnType<typeof sqliteD1>['raw'];
let repo: NotificationsRepository;
let reads: NotificationsReadModel;
let service: NotificationsService;

beforeEach(() => {
  const made = sqliteD1(...APP_MIGRATIONS);
  raw = made.raw;
  db = createDatabase(made.d1);
  repo = new NotificationsRepository(db);
  reads = new NotificationsReadModel(db);
  service = new NotificationsService(repo, { reads });
});

const story = (url: string): ScrapedItem => ({
  url,
  title: url,
  source: '',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: 0,
});

describe('setFeedNotification and feedNotifications', () => {
  it('sets one of the person’s feeds, then replaces it', async () => {
    const feed = (await dataServices(db).models.feeds.addFeed(
      1,
      'https://a.test/f',
      'A',
    ))!;
    expect(
      await service.setFeedNotification(1, feed.id, {
        filter: 'unread',
        channels: ['web'],
      }),
    ).toEqual({ created: true });
    expect(
      await service.setFeedNotification(1, feed.id, {
        filter: 'focus',
        channels: ['email', 'webhook'],
      }),
    ).toEqual({ created: false });
    expect(await reads.feedNotifications(1)).toEqual([
      {
        feed_id: feed.id,
        source_id: feed.source_id,
        feed_title: 'A',
        filter: 'focus',
        channels: ['email', 'webhook'],
      },
    ]);
    expect(await repo.notifiedUserIds()).toEqual([1]);
  });

  it('refuses a feed that is not the person’s', async () => {
    const feed = (await dataServices(db).models.feeds.addFeed(
      2,
      'https://a.test/f',
    ))!;
    expect(
      await service.setFeedNotification(1, feed.id, {
        filter: 'unread',
        channels: ['web'],
      }),
    ).toBeUndefined();
  });

  it('leaves out muted and unfollowed feeds', async () => {
    const main = dataServices(db);
    const muted = (await main.models.feeds.addFeed(1, 'https://a.test/f'))!;
    const gone = (await main.models.feeds.addFeed(1, 'https://b.test/f'))!;
    for (const f of [muted, gone]) {
      await service.setFeedNotification(1, f.id, {
        filter: 'unread',
        channels: ['web'],
      });
    }
    await main.models.feeds.updateFeed(1, muted.id, { muted: true });
    await main.subscriptions.removeFeed(1, gone.id);
    expect(await reads.feedNotifications(1)).toEqual([]);
  });

  it('notifies again once a timed mute has run out', async () => {
    const main = dataServices(db);
    const feed = (await main.models.feeds.addFeed(1, 'https://a.test/f'))!;
    await service.setFeedNotification(1, feed.id, {
      filter: 'unread',
      channels: ['web'],
    });
    await main.models.feeds.updateFeed(1, feed.id, {
      muted: true,
      muted_until: '2000-01-01 00:00:00',
    });
    expect(await reads.feedNotifications(1)).toHaveLength(1);
  });

  it('removes a setting once, then says there was none', async () => {
    const feed = (await dataServices(db).models.feeds.addFeed(
      1,
      'https://a.test/f',
    ))!;
    await service.setFeedNotification(1, feed.id, {
      filter: 'unread',
      channels: ['web'],
    });
    expect([
      await repo.removeFeedNotification(1, feed.id),
      await repo.removeFeedNotification(1, feed.id),
    ]).toEqual([true, false]);
  });
});

describe('undeliveredStories and claimDelivery', () => {
  it('lists the edition’s stories until each is claimed, and claims once', async () => {
    const main = dataServices(db);
    const feed = (await main.models.feeds.addFeed(1, 'https://a.test/f'))!;
    await main.models.reading.writeEdition(feed.source_id, '2026-10-02', [
      story('https://x/1'),
      story('https://x/2'),
    ]);
    const [first, second] = await reads.undeliveredStories(
      1,
      feed.source_id,
      '2026-10-02',
    );
    expect([
      await repo.claimDelivery(1, first!.id),
      await repo.claimDelivery(1, first!.id),
    ]).toEqual([true, false]);
    const undelivered = await reads.undeliveredStories(
      1,
      feed.source_id,
      '2026-10-02',
    );
    expect(undelivered.map((s) => s.id)).toEqual([second!.id]);
    expect(
      await reads.undeliveredStories(2, feed.source_id, '2026-10-02'),
    ).toHaveLength(2);
  });
});

describe('the daily counts', () => {
  it('counts the emailed notifications of the last day only', async () => {
    await repo.claimDelivery(1, 10);
    await repo.claimDelivery(1, 11);
    await repo.markEmailed(1, 10);
    await repo.markEmailed(1, 11);
    raw.exec(
      "UPDATE notification_deliveries SET created_at = datetime('now', '-2 days') WHERE article_id = 11",
    );
    expect(await repo.emailsToday(1)).toBe(1);
    expect(await repo.emailsToday(2)).toBe(0);
  });

  it('counts the stories the person emailed in the last day', async () => {
    await repo.recordStoryEmail(1, 5, 3);
    await repo.recordStoryEmail(1, 6, 1);
    raw.exec(
      "UPDATE story_emails SET created_at = datetime('now', '-2 days') WHERE article_id = 6",
    );
    expect(await repo.storyEmailsToday(1)).toBe(1);
  });
});

describe('rules', () => {
  it('adds a rule for every feed, lists and removes it', async () => {
    const rule = await service.addRule(1, {
      kind: 'title',
      value: 'rust',
      is_regex: false,
      scope: 'all',
      channels: ['web'],
    });
    expect(rule).toMatchObject({
      kind: 'title',
      value: 'rust',
      scope: 'all',
      channels: ['web'],
    });
    expect(await repo.rules(1)).toHaveLength(1);
    expect(await repo.ruleUserIds()).toEqual([1]);
    expect(await repo.removeRule(2, rule!.id)).toBe(false);
    expect(await repo.removeRule(1, rule!.id)).toBe(true);
  });

  it('refuses a feed or section that is not the person’s', async () => {
    const main = dataServices(db);
    const feed = (await main.models.feeds.addFeed(2, 'https://a.test/f'))!;
    const section = await main.subscriptions.addSection(2, 'Tech');
    const base = {
      kind: 'title',
      value: 'x',
      is_regex: false,
      channels: ['web'],
    } as const;
    expect(
      await service.addRule(1, { ...base, scope: 'feed', feed_id: feed.id }),
    ).toBeUndefined();
    expect(
      await service.addRule(1, {
        ...base,
        scope: 'section',
        section_id: section.id,
      }),
    ).toBeUndefined();
    expect(
      await service.addRule(2, { ...base, scope: 'feed', feed_id: feed.id }),
    ).toMatchObject({
      feed_id: feed.id,
      is_regex: false,
    });
  });
});

describe('undeliveredFollowedStories', () => {
  it('lists today’s undelivered stories from unmuted feeds with their feed and section', async () => {
    const main = dataServices(db);
    const section = await main.subscriptions.addSection(1, 'Tech');
    const a = (await main.models.feeds.addFeed(1, 'https://a.test/f', 'A'))!;
    const muted = (await main.models.feeds.addFeed(1, 'https://b.test/f'))!;
    await main.models.feeds.updateFeed(1, a.id, { section_id: section.id });
    await main.models.feeds.updateFeed(1, muted.id, { muted: true });
    await main.models.reading.writeEdition(a.source_id, '2026-10-02', [
      story('https://x/1'),
      story('https://x/2'),
    ]);
    await main.models.reading.writeEdition(muted.source_id, '2026-10-02', [
      story('https://x/m'),
    ]);
    const all = await reads.undeliveredFollowedStories(1, '2026-10-02');
    expect(
      all.map((s) => [s.url, s.feed_id, s.section_id, s.feed_title]),
    ).toEqual([
      ['https://x/2', a.id, section.id, 'A'],
      ['https://x/1', a.id, section.id, 'A'],
    ]);
    await repo.claimDelivery(1, all[0]!.id);
    expect(
      await reads.undeliveredFollowedStories(1, '2026-10-02'),
    ).toHaveLength(1);
  });
});

describe('noteSeen and lastSeen', () => {
  it('keeps the latest day, and nothing before it was noted', async () => {
    expect(await repo.lastSeen(1)).toBeUndefined();
    await repo.noteSeen(1, '2026-10-01');
    await repo.noteSeen(1, '2026-10-02');
    expect(await repo.lastSeen(1)).toBe('2026-10-02');
  });
});

describe('the plans of the notification queries', () => {
  it('counts the last day’s emails through the partial index of emailed deliveries', async () => {
    const recorded = recordedDatabase();
    await new NotificationsRepository(recorded.db).emailsToday(1);
    expectIndexed(recorded.planOf('"notification_deliveries"'), [
      'idx_notification_deliveries_emailed',
    ]);
  });

  it('counts the last day’s story emails through the user and time index', async () => {
    const recorded = recordedDatabase();
    await new NotificationsRepository(recorded.db).storyEmailsToday(1);
    expectIndexed(recorded.planOf('"story_emails"'), ['idx_story_emails_user']);
  });

  it.each([
    [
      'undeliveredStories',
      async (notifications: NotificationsReadModel) =>
        notifications.undeliveredStories(1, 1, '2026-10-02'),
    ],
    [
      'undeliveredFollowedStories',
      async (notifications: NotificationsReadModel) =>
        notifications.undeliveredFollowedStories(1, '2026-10-02'),
    ],
  ])(
    'probes the deliveries of one story at a time in %s, not the whole list',
    async (_name, run) => {
      const recorded = recordedDatabase();
      await run(new NotificationsReadModel(recorded.db));
      const plan = recorded.planOf('"articles"');
      expect(plan).toContain('sqlite_autoindex_notification_deliveries_1');
      expect(plan).toContain('CORRELATED SCALAR SUBQUERY');
      expect(plan).not.toMatch(THE_PLANS_OF_THE_PATTERN);
    },
  );

  it('does not count a delivery that was claimed but never emailed', async () => {
    await repo.claimDelivery(1, 10);
    expect(await repo.emailsToday(1)).toBe(0);
    await repo.markEmailed(1, 10);
    expect(await repo.emailsToday(1)).toBe(1);
  });
});
