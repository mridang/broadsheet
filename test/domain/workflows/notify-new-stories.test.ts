import { beforeEach, describe, expect, it } from '@jest/globals';

import { z } from 'zod';
import { createDatabase } from '@/domain/db/client';
import { STORIES_PER_FEED } from '@/domain/modules/audience';
import { WebhooksRepository, WebhooksService } from '@/domain/modules/webhooks';
import { PushRepository, PushService } from '@/domain/modules/push';
import { dataServices } from '@/domain/services';
import { fixtureAi } from '../fixtures';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { captureLogs } from '../../helpers/logs';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import {
  answering,
  following,
  keys,
  mailbox,
  notifying,
  notifyWorkflows,
} from '../../helpers/notify';
import type { Database } from '@/domain/db/client';
import type { NotifyEnvironment } from '@/domain/workflows';
import type { SafeFetcher } from '@/domain/outbound/safe-fetch';

captureLogs();
let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

/** Tell person `userId` about 2026-10-02's stories, with these bindings and fetch. */
async function notifyAs(
  env: NotifyEnvironment,
  userId: number,
  fetcher?: SafeFetcher,
) {
  return notifyWorkflows(db, env).notifyNewStories.run(
    env,
    userId,
    '2026-10-02',
    fetcher,
  );
}

describe('NotifyNewStories', () => {
  it('tells nobody who has no notifying feeds', async () => {
    const { fetcher, calls } = answering();
    expect(await notifyAs({}, 1, fetcher)).toEqual({
      stories: 0,
      pushed: 0,
      emailed: 0,
      hooked: 0,
    });
    expect(calls).toEqual([]);
  });

  it('pushes each new story once, even when the run is repeated', async () => {
    const { env, p256dh, auth } = await keys();
    const { user } = await notifying(db, ['web']);
    await new PushService(new PushRepository(db)).add(user.id, {
      endpoint: 'https://push.example.com/a',
      p256dh,
      auth,
    });
    const { fetcher, calls } = answering(201, 201);
    expect(await notifyAs(env, user.id, fetcher)).toEqual({
      stories: 2,
      pushed: 2,
      emailed: 0,
      hooked: 0,
    });
    expect(calls).toHaveLength(2);
    const again = await notifyAs(env, user.id, fetcher);
    expect(again.stories).toBe(0);
  });

  it(`stops at ${STORIES_PER_FEED} stories a feed and run`, async () => {
    const { user } = await notifying(db, ['webhook'], 'unread', [
      'A',
      'B',
      'C',
      'D',
      'E',
    ]);
    const result = await notifyAs({}, user.id);
    expect(result.stories).toBe(STORIES_PER_FEED);
  });

  it('leaves out disliked stories, and with focus keeps only liked ones', async () => {
    const { user } = await notifying(db, ['webhook'], 'focus', [
      'Rust news',
      'Go news',
      'Ads',
    ]);
    await dataServices(db).filters.addClassifier(user.id, {
      kind: 'title',
      value: 'rust',
      score: 1,
    });
    const result = await notifyAs({}, user.id);
    expect(result.stories).toBe(1);
  });

  it('emails the person their story under the feed’s name', async () => {
    const { user } = await notifying(db, ['email'], 'unread', ['One']);
    const mail = mailbox();
    const result = await notifyAs(mail, user.id);
    expect(result.emailed).toBe(1);
    expect(mail.sent[0]).toMatchObject({ to: 'me@b.co', subject: 'Feed: One' });
    expect(await dataServices(db).notifications.emailsToday(user.id)).toBe(1);
  });

  it('sends no email when email is not set up', async () => {
    const { user } = await notifying(db, ['email'], 'unread', ['One']);
    const result = await notifyAs({}, user.id);
    expect(result).toMatchObject({ stories: 1, emailed: 0 });
  });

  it('counts no email the mail service refused', async () => {
    const { user } = await notifying(db, ['email'], 'unread', ['One']);
    const result = await notifyAs(mailbox(true), user.id);
    expect(result).toMatchObject({ stories: 1, emailed: 0 });
    expect(await dataServices(db).notifications.emailsToday(user.id)).toBe(0);
  });

  it('stops emailing once the daily cap is reached', async () => {
    const { user } = await notifying(db, ['email'], 'unread', ['One']);
    const counts = dataServices(db).notifications;
    for (let id = 1000; id < 1025; id++) {
      await counts.claimDelivery(user.id, id);
      await counts.markEmailed(user.id, id);
    }
    const mail = mailbox();
    const result = await notifyAs(mail, user.id);
    expect(result.emailed).toBe(0);
    expect(mail.sent).toEqual([]);
  });

  it('sends a webhook story event naming the feed and story', async () => {
    const { user, feed } = await notifying(db, ['webhook'], 'unread', ['One']);
    await new WebhooksService(new WebhooksRepository(db)).add(
      user.id,
      'https://hooks.example.com/s',
      ['story'],
      's',
    );
    const { fetcher, calls } = answering(204);
    const result = await notifyAs({}, user.id, fetcher);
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

  it('notifies about stories a rule matches, at most three a rule', async () => {
    const { user } = await following(db, [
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
    const result = await notifyAs({}, user.id);
    expect(result.stories).toBe(STORIES_PER_FEED);
  });

  it('tells about a story once when a feed and a rule both find it', async () => {
    const { user } = await notifying(db, ['webhook'], 'unread', ['Rust']);
    await dataServices(db).notifications.addRule(user.id, {
      kind: 'title',
      value: 'rust',
      is_regex: false,
      scope: 'all',
      channels: ['webhook'],
    });
    const result = await notifyAs({}, user.id);
    expect(result.stories).toBe(1);
  });

  it('notifies about stories Workers AI says match a prompt rule', async () => {
    const { user } = await following(db, ['Rust 1', 'Go', 'Rust 2']);
    await dataServices(db).notifications.addRule(user.id, {
      kind: 'prompt',
      value: 'news about Rust',
      is_regex: false,
      scope: 'all',
      channels: ['webhook'],
    });
    let asked = 0;
    const AI = fixtureAi(async (_model, input) => {
      asked += 1;
      return {
        response: z
          .looseObject({
            messages: z.array(z.looseObject({ content: z.string() })),
          })
          .parse(input)
          .messages[1]!.content.includes('Story: Rust')
          ? 'Yes'
          : 'No',
      };
    });
    const result = await notifyAs({ AI }, user.id);
    expect(result.stories).toBe(2);
    expect(asked).toBe(3);
  });

  it('matches nothing with a prompt rule when Workers AI is missing', async () => {
    const { user } = await following(db, ['Rust 1']);
    await dataServices(db).notifications.addRule(user.id, {
      kind: 'prompt',
      value: 'news about Rust',
      is_regex: false,
      scope: 'all',
      channels: ['webhook'],
    });
    const result = await notifyAs({}, user.id);
    expect(result.stories).toBe(0);
  });

  it('tells nobody who has been away for more than 90 days', async () => {
    const { user } = await notifying(db, ['webhook'], 'unread', ['One']);
    await dataServices(db).notifications.noteSeen(user.id, '2026-06-01');
    const result = await notifyAs({}, user.id);
    expect(result.stories).toBe(0);
  });
});
