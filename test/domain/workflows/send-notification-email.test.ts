import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { DAILY_NOTIFICATION_EMAILS } from '@/domain/modules/audience';
import { SendNotificationEmail } from '@/domain/workflows/send-notification-email';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { captureLogs } from '../../helpers/logs';
import { mailbox, notifying } from '../../helpers/notify';
import type { Database } from '@/domain/db/client';

const logs = captureLogs();
let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

/** The first unsent story of the person's feed, which a delivery would email. */
async function firstStory(userId: number, sourceId: number) {
  const [story] = await dataServices(db).notifications.undeliveredStories(
    userId,
    sourceId,
    '2026-10-02',
  );
  return story!;
}

describe('SendNotificationEmail', () => {
  it('sends nothing when email is not set up', async () => {
    const { user, feed } = await notifying(db, ['email'], 'unread', ['One']);
    const sender = new SendNotificationEmail(dataServices(db).notifications);
    const story = await firstStory(user.id, feed.source_id);
    expect(await sender.run({}, user, 'Feed', story)).toBe(false);
  });

  it('emails the story under the feed’s name and counts it', async () => {
    const { user, feed } = await notifying(db, ['email'], 'unread', ['One']);
    const mail = mailbox();
    const sender = new SendNotificationEmail(dataServices(db).notifications);
    const story = await firstStory(user.id, feed.source_id);
    await dataServices(db).notifications.claimDelivery(user.id, story.id);
    expect(await sender.run(mail, user, 'Feed', story)).toBe(true);
    expect(mail.sent[0]).toMatchObject({ to: 'me@b.co', subject: 'Feed: One' });
    expect(await dataServices(db).notifications.emailsToday(user.id)).toBe(1);
  });

  it('counts no email the mail service refused', async () => {
    const { user, feed } = await notifying(db, ['email'], 'unread', ['One']);
    const sender = new SendNotificationEmail(dataServices(db).notifications);
    const story = await firstStory(user.id, feed.source_id);
    await dataServices(db).notifications.claimDelivery(user.id, story.id);
    expect(await sender.run(mailbox(true), user, 'Feed', story)).toBe(false);
    expect(logs.lines.length).toBeGreaterThan(0);
    expect(await dataServices(db).notifications.emailsToday(user.id)).toBe(0);
  });

  it('sends nothing once the daily cap is reached', async () => {
    const { user, feed } = await notifying(db, ['email'], 'unread', ['One']);
    const counts = dataServices(db).notifications;
    for (let id = 1000; id < 1000 + DAILY_NOTIFICATION_EMAILS; id++) {
      await counts.claimDelivery(user.id, id);
      await counts.markEmailed(user.id, id);
    }
    const mail = mailbox();
    const sender = new SendNotificationEmail(counts);
    const story = await firstStory(user.id, feed.source_id);
    await counts.claimDelivery(user.id, story.id);
    expect(await sender.run(mail, user, 'Feed', story)).toBe(false);
    expect(mail.sent).toEqual([]);
  });
});
