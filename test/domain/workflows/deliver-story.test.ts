import { beforeEach, describe, expect, it } from '@jest/globals';

import { z } from 'zod';
import { createDatabase } from '@/domain/db/client';
import { WebhooksRepository, WebhooksService } from '@/domain/modules/webhooks';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { answering, notifying, notifyWorkflows } from '../../helpers/notify';
import type { Database } from '@/domain/db/client';
import type { StoryNotifications } from '@/domain/workflows/deliver-story';

const none: StoryNotifications = {
  stories: 0,
  pushed: 0,
  emailed: 0,
  hooked: 0,
};

let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

describe('DeliverStory', () => {
  it('delivers a story by each channel it is set for, and counts it', async () => {
    const { user, feed } = await notifying(db, ['webhook'], 'unread', ['One']);
    await new WebhooksService(new WebhooksRepository(db)).add(
      user.id,
      'https://hooks.example.com/s',
      ['story'],
      's',
    );
    const [story] = await dataServices(db).notifications.undeliveredStories(
      user.id,
      feed.source_id,
      '2026-10-02',
    );
    const { fetcher, calls } = answering(204);
    const totals = await notifyWorkflows(db).deliver.run(
      { env: {}, userId: user.id, user, fetcher },
      { feed_id: feed.id, feed_title: 'Feed' },
      ['webhook'],
      story!,
      none,
    );
    expect(totals).toEqual({ stories: 1, pushed: 0, emailed: 0, hooked: 1 });
    expect(JSON.parse(z.string().parse(calls[0]?.init.body))).toMatchObject({
      event: 'story',
      data: { title: 'One', url: 'https://x/0' },
    });
  });

  it('passes over a story already claimed and counts nothing', async () => {
    const { user, feed } = await notifying(db, ['webhook'], 'unread', ['One']);
    const [story] = await dataServices(db).notifications.undeliveredStories(
      user.id,
      feed.source_id,
      '2026-10-02',
    );
    await dataServices(db).notifications.claimDelivery(user.id, story!.id);
    const totals = await notifyWorkflows(db).deliver.run(
      { env: {}, userId: user.id, user, fetcher: answering().fetcher },
      { feed_id: feed.id, feed_title: 'Feed' },
      ['webhook'],
      story!,
      none,
    );
    expect(totals).toEqual(none);
  });
});
