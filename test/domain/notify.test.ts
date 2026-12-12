import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { z } from 'zod';
import { createDatabase } from '@/domain/db/client';
import {
  deliverWebhooks,
  notifies,
  notifyNewStories,
  briefingReadyNotice,
  issueReadyNotice,
  sendBriefingReady,
  sendIssueReady,
  stillActive,
  STORIES_PER_FEED,
} from '@/domain/notify';
import { dataServices } from '@/domain/services';
import { PushRepository, PushService } from '@/domain/modules/push';
import { WebhooksRepository, WebhooksService } from '@/domain/modules/webhooks';
import { base64Url } from '@/domain/outbound/tokens';
import { APP_MIGRATIONS } from '../helpers/db/migrations';
import { sqliteD1 } from '../helpers/db/sqlite-d1';
import { fixtureAi } from './fixtures';
import type {
  SafeFetcher,
  SafeRequestInit,
} from '@/domain/outbound/safe-fetch';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';

const POSTS_THE_SIGNED_EVENT_PATTERN = /^sha256=[0-9a-f]{64}$/u;
const OPENS_THAT_DAY_S_PAPER_PATTERN = /\/edition\/2026-11-01$/u;
const NAMES_THE_BRIEFING_AND_PATTERN = /\/api\/editions\/self\/briefings\/4$/u;

let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

/** A fetcher answering each call with the next status, recording what was sent. */
function answering(...statuses: number[]) {
  const calls: { url: string; init: SafeRequestInit }[] = [];
  const fetcher: SafeFetcher = async (url, init) => {
    calls.push({ url, init });
    return new Response(null, { status: statuses[calls.length - 1] ?? 201 });
  };
  return { fetcher, calls };
}

/** VAPID keys and a browser's keys, as real P-256 pairs. */
async function keys() {
  const signing = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign'],
  );
  const browser = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits'],
  );
  const raw = async (key: CryptoKey) =>
    base64Url(new Uint8Array(await crypto.subtle.exportKey('raw', key)));
  const privateJwk = await crypto.subtle.exportKey('jwk', signing.privateKey);
  return {
    env: {
      VAPID_PUBLIC_KEY: await raw(signing.publicKey),
      VAPID_PRIVATE_KEY: privateJwk.d!,
      VAPID_SUBJECT: 'mailto:test@broadsheet.test',
    },
    p256dh: await raw(browser.publicKey),
    auth: base64Url(new Uint8Array(16)),
  };
}

describe('sendIssueReady', () => {
  it('pushes to each browser, forgets the gone ones and counts the failures', async () => {
    const { env, p256dh, auth } = await keys();
    const push = new PushService(new PushRepository(db));
    for (const name of ['ok', 'gone', 'down']) {
      await push.add(1, {
        endpoint: `https://push.example.com/${name}`,
        p256dh,
        auth,
      });
    }
    // Newest first: down, gone, ok.
    const { fetcher, calls } = answering(500, 410, 201);
    expect(await sendIssueReady(env, db, 1, '2026-10-02', fetcher)).toEqual({
      sent: 1,
      failed: 1,
      removed: 1,
    });
    expect(calls[0]?.init.method).toBe('POST');
    expect(calls[0]?.init.headers).toMatchObject({
      'Content-Encoding': 'aes128gcm',
    });
    const subs = await push.list(1);
    expect(subs.map((s) => s.endpoint)).toEqual([
      'https://push.example.com/down',
      'https://push.example.com/ok',
    ]);
  });

  it('sends nothing without VAPID keys', async () => {
    const { fetcher, calls } = answering();
    expect(await sendIssueReady({}, db, 1, '2026-10-02', fetcher)).toEqual({
      sent: 0,
      failed: 0,
      removed: 0,
    });
    expect(calls).toEqual([]);
  });

  it('counts a browser whose keys cannot be used as failed', async () => {
    const { env } = await keys();
    await new PushService(new PushRepository(db)).add(1, {
      endpoint: 'https://push.example.com/x',
      p256dh: 'not base64!',
      auth: 'x',
    });
    const { fetcher, calls } = answering();
    expect(
      await sendIssueReady(env, db, 1, '2026-10-02', fetcher),
    ).toMatchObject({ failed: 1 });
    expect(calls).toEqual([]);
  });
});

describe('deliverWebhooks', () => {
  it('posts the signed event to the hooks that want it', async () => {
    const hooks = new WebhooksService(new WebhooksRepository(db));
    await hooks.add(1, 'https://hooks.example.com/save', ['save'], 'shh');
    await hooks.add(1, 'https://hooks.example.com/like', ['like'], 'shh');
    const { fetcher, calls } = answering(204);
    const at = new Date('2026-10-02T08:00:00.123Z');
    expect(
      await deliverWebhooks(
        db,
        1,
        'save',
        { article_id: '7' },
        fetcher,
        () => at,
      ),
    ).toBe(1);
    expect(calls.map((c) => c.url)).toEqual(['https://hooks.example.com/save']);
    expect(JSON.parse(z.string().parse(calls[0]?.init.body))).toEqual({
      event: 'save',
      occurred_at: '2026-10-02T08:00:00Z',
      data: { article_id: '7' },
    });
    expect(calls[0]?.init.headers).toMatchObject({
      'Content-Type': 'application/json',
      'Webhook-Timestamp': String(Math.floor(at.getTime() / 1000)),
      'Webhook-Signature': expect.stringMatching(
        POSTS_THE_SIGNED_EVENT_PATTERN,
      ),
    });
    expect(calls[0]?.init.redirect).toBe('manual');
  });

  it('does not count a hook that refused the delivery', async () => {
    await new WebhooksService(new WebhooksRepository(db)).add(
      1,
      'https://hooks.example.com/x',
      ['like'],
      's',
    );
    const { fetcher } = answering(500);
    expect(await deliverWebhooks(db, 1, 'like', {}, fetcher)).toBe(0);
  });
});

describe('notifies', () => {
  it.each([
    ['unread', -1, false],
    ['unread', -2, false],
    ['unread', 0, true],
    ['unread', 1, true],
    ['focus', 0, false],
    ['focus', 1, true],
  ] as const)(
    'under %s, a story scored %d notifies: %s',
    (filter, score, yes) => {
      expect(notifies(filter, score)).toBe(yes);
    },
  );
});

const story = (url: string, title: string): ScrapedItem => ({
  url,
  title,
  source: '',
  favicon: '',
  summary: 'S',
  image: '',
  published_at: '',
  points: 0,
});

/** A mail binding that records what it was asked to send. */
function mailbox(fails = false) {
  const sent: (EmailMessage | EmailMessageBuilder)[] = [];
  return {
    sent,
    EMAIL: {
      send: async (
        message: EmailMessage | EmailMessageBuilder,
      ): Promise<EmailSendResult> => {
        if (fails) {
          throw new Error('refused');
        }
        sent.push(message);
        return { messageId: 'm' };
      },
    } satisfies SendEmail,
    EMAIL_FROM: 'paper@broadsheet.test',
  };
}

/** Person 1 follows one feed with these stories today, notifying by `channels`. */
async function notifying(
  channels: ('web' | 'email' | 'webhook')[],
  filter: 'unread' | 'focus' = 'unread',
  titles: readonly string[] = ['One', 'Two'],
) {
  const repo = dataServices(db);
  const user = await repo.identity.upsertUser({ sub: 'g', email: 'me@b.co' });
  const feed = (await repo.models.feeds.addFeed(
    user.id,
    'https://a.test/f',
    'Feed',
  ))!;
  await repo.models.reading.writeEdition(
    feed.source_id,
    '2026-10-02',
    titles.map((t, index) => story(`https://x/${index}`, t)),
  );
  await dataServices(db).notifications.setFeedNotification(user.id, feed.id, {
    filter,
    channels,
  });
  return { user, feed };
}

describe('notifyNewStories', () => {
  it('tells nobody who has no notifying feeds', async () => {
    const { fetcher, calls } = answering();
    expect(await notifyNewStories({}, db, 1, '2026-10-02', fetcher)).toEqual({
      stories: 0,
      pushed: 0,
      emailed: 0,
      hooked: 0,
    });
    expect(calls).toEqual([]);
  });

  it('pushes each new story once, even when the run is repeated', async () => {
    const { env, p256dh, auth } = await keys();
    const { user } = await notifying(['web']);
    await new PushService(new PushRepository(db)).add(user.id, {
      endpoint: 'https://push.example.com/a',
      p256dh,
      auth,
    });
    const { fetcher, calls } = answering(201, 201);
    expect(
      await notifyNewStories(env, db, user.id, '2026-10-02', fetcher),
    ).toEqual({
      stories: 2,
      pushed: 2,
      emailed: 0,
      hooked: 0,
    });
    expect(calls).toHaveLength(2);
    const again = await notifyNewStories(
      env,
      db,
      user.id,
      '2026-10-02',
      fetcher,
    );
    expect(again.stories).toBe(0);
  });

  it(`stops at ${STORIES_PER_FEED} stories a feed and run`, async () => {
    const { user } = await notifying(['webhook'], 'unread', [
      'A',
      'B',
      'C',
      'D',
      'E',
    ]);
    const result = await notifyNewStories({}, db, user.id, '2026-10-02');
    expect(result.stories).toBe(STORIES_PER_FEED);
  });

  it('leaves out disliked stories, and with focus keeps only liked ones', async () => {
    const { user } = await notifying(['webhook'], 'focus', [
      'Rust news',
      'Go news',
      'Ads',
    ]);
    const repo = dataServices(db);
    await repo.filters.addClassifier(user.id, {
      kind: 'title',
      value: 'rust',
      score: 1,
    });
    const result = await notifyNewStories({}, db, user.id, '2026-10-02');
    expect(result.stories).toBe(1);
  });

  it('emails the person their story under the feed’s name', async () => {
    const { user } = await notifying(['email'], 'unread', ['One']);
    const mail = mailbox();
    const result = await notifyNewStories(mail, db, user.id, '2026-10-02');
    expect(result.emailed).toBe(1);
    expect(mail.sent[0]).toMatchObject({ to: 'me@b.co', subject: 'Feed: One' });
    expect(await dataServices(db).notifications.emailsToday(user.id)).toBe(1);
  });

  it('sends no email when email is not set up', async () => {
    const { user } = await notifying(['email'], 'unread', ['One']);
    const result = await notifyNewStories({}, db, user.id, '2026-10-02');
    expect(result).toMatchObject({ stories: 1, emailed: 0 });
  });

  it('counts no email the mail service refused', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = await notifying(['email'], 'unread', ['One']);
    const result = await notifyNewStories(
      mailbox(true),
      db,
      user.id,
      '2026-10-02',
    );
    expect(result).toMatchObject({ stories: 1, emailed: 0 });
    expect(await dataServices(db).notifications.emailsToday(user.id)).toBe(0);
  });

  it('stops emailing once the daily cap is reached', async () => {
    const { user } = await notifying(['email'], 'unread', ['One']);
    const counts = dataServices(db).notifications;
    for (let id = 1000; id < 1025; id++) {
      await counts.claimDelivery(user.id, id);
      await counts.markEmailed(user.id, id);
    }
    const mail = mailbox();
    const result = await notifyNewStories(mail, db, user.id, '2026-10-02');
    expect(result.emailed).toBe(0);
    expect(mail.sent).toEqual([]);
  });

  it('sends a webhook story event naming the feed and story', async () => {
    const { user, feed } = await notifying(['webhook'], 'unread', ['One']);
    await new WebhooksService(new WebhooksRepository(db)).add(
      user.id,
      'https://hooks.example.com/s',
      ['story'],
      's',
    );
    const { fetcher, calls } = answering(204);
    const result = await notifyNewStories(
      {},
      db,
      user.id,
      '2026-10-02',
      fetcher,
    );
    expect(result.hooked).toBe(1);
    expect(JSON.parse(z.string().parse(calls[0]?.init.body))).toMatchObject({
      event: 'story',
      data: {
        feed_id: String(feed.id),
        feed_title: 'Feed',
        title: 'One',
        url: 'https://x/0',
      },
    });
  });
});

describe('stillActive', () => {
  it.each([
    [undefined, true],
    ['2026-07-04', true],
    ['2026-07-03', false],
  ])('last seen %s is active on 2026-10-02: %s', (seen, yes) => {
    expect(stillActive(seen, '2026-10-02')).toBe(yes);
  });
});

describe('notifyNewStories rules and activity', () => {
  /** Person 1 follows one feed with these stories today and no feed notifications. */
  async function following(titles: readonly string[]) {
    const repo = dataServices(db);
    const user = await repo.identity.upsertUser({ sub: 'g', email: 'me@b.co' });
    const feed = (await repo.models.feeds.addFeed(
      user.id,
      'https://a.test/f',
      'Feed',
    ))!;
    await repo.models.reading.writeEdition(
      feed.source_id,
      '2026-10-02',
      titles.map((t, index) => story(`https://x/${index}`, t)),
    );
    return { user, feed };
  }

  it('notifies about stories a rule matches, at most three a rule', async () => {
    const { user } = await following([
      'Rust 1',
      'Rust 2',
      'Rust 3',
      'Rust 4',
      'Go',
    ]);
    await dataServices(db).notifications.addRule(user.id, {
      kind: 'title',
      value: 'rust',
      is_regex: false,
      scope: 'all',
      channels: ['webhook'],
    });
    const result = await notifyNewStories({}, db, user.id, '2026-10-02');
    expect(result.stories).toBe(STORIES_PER_FEED);
  });

  it('tells about a story once when a feed and a rule both find it', async () => {
    const { user } = await notifying(['webhook'], 'unread', ['Rust']);
    await dataServices(db).notifications.addRule(user.id, {
      kind: 'title',
      value: 'rust',
      is_regex: false,
      scope: 'all',
      channels: ['webhook'],
    });
    const result = await notifyNewStories({}, db, user.id, '2026-10-02');
    expect(result.stories).toBe(1);
  });

  it('notifies about stories Workers AI says match a prompt rule', async () => {
    const { user } = await following(['Rust 1', 'Go', 'Rust 2']);
    await dataServices(db).notifications.addRule(user.id, {
      kind: 'prompt',
      value: 'news about Rust',
      is_regex: false,
      scope: 'all',
      channels: ['webhook'],
    });
    const run = jest.fn(async (_model: string, input: unknown) => ({
      response: z
        .looseObject({
          messages: z.array(z.looseObject({ content: z.string() })),
        })
        .parse(input)
        .messages[1]!.content.includes('Story: Rust')
        ? 'Yes'
        : 'No',
    }));
    const AI = fixtureAi(run);
    const result = await notifyNewStories({ AI }, db, user.id, '2026-10-02');
    expect(result.stories).toBe(2);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it('matches nothing with a prompt rule when Workers AI is missing', async () => {
    const { user } = await following(['Rust 1']);
    await dataServices(db).notifications.addRule(user.id, {
      kind: 'prompt',
      value: 'news about Rust',
      is_regex: false,
      scope: 'all',
      channels: ['webhook'],
    });
    const result = await notifyNewStories({}, db, user.id, '2026-10-02');
    expect(result.stories).toBe(0);
  });

  it('tells nobody who has been away for more than 90 days', async () => {
    const { user } = await notifying(['webhook'], 'unread', ['One']);
    await dataServices(db).notifications.noteSeen(user.id, '2026-06-01');
    const result = await notifyNewStories({}, db, user.id, '2026-10-02');
    expect(result.stories).toBe(0);
  });
});

describe('issueReadyNotice', () => {
  it('opens that day’s paper', () => {
    expect(issueReadyNotice('2026-11-01').url).toMatch(
      OPENS_THAT_DAY_S_PAPER_PATTERN,
    );
  });
});

describe('briefingReadyNotice', () => {
  it('names the briefing and opens it', () => {
    expect(briefingReadyNotice(4, 'Morning Daily Briefing')).toMatchObject({
      body: 'Morning Daily Briefing is ready.',
      tag: 'briefing-4',
    });
    expect(briefingReadyNotice(4, 'x').url).toMatch(
      NAMES_THE_BRIEFING_AND_PATTERN,
    );
  });
});

describe('sendBriefingReady', () => {
  it('sends nothing without the VAPID keys', async () => {
    const { fetcher, calls } = answering();
    await sendBriefingReady({}, db, 1, 4, 'Morning', fetcher);
    expect(calls).toHaveLength(0);
  });

  it('pushes to each browser the person subscribed', async () => {
    const { env, p256dh, auth } = await keys();
    await new PushService(new PushRepository(db)).add(1, {
      endpoint: 'https://push.example.com/ok',
      p256dh,
      auth,
    });
    const { fetcher, calls } = answering(201);
    const briefing = await sendBriefingReady(env, db, 1, 4, 'Morning', fetcher);
    expect(briefing.sent).toBe(1);
    expect(calls).toHaveLength(1);
  });
});
