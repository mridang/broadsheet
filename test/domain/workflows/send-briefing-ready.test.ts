import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { NoticesService } from '@/domain/modules/notices';
import { PushRepository, PushService } from '@/domain/modules/push';
import { CappedPost } from '@/domain/outbound/post';
import { PushToBrowsers } from '@/domain/workflows/push-to-browsers';
import { SendBriefingReady } from '@/domain/workflows/send-briefing-ready';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { answering, keys } from '../../helpers/notify';
import type { Database } from '@/domain/db/client';

let db: Database;
let sendBriefingReady: SendBriefingReady;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  sendBriefingReady = new SendBriefingReady(
    new PushToBrowsers(
      new PushService(new PushRepository(db)),
      new CappedPost(),
    ),
    new NoticesService({ name: 'Broadsheet', url: 'https://paper.test' }),
  );
});

describe('SendBriefingReady', () => {
  it('sends nothing without the VAPID keys', async () => {
    const { fetcher, calls } = answering();
    await sendBriefingReady.run({}, 1, 4, 'Morning', fetcher);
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
    const briefing = await sendBriefingReady.run(env, 1, 4, 'Morning', fetcher);
    expect(briefing.sent).toBe(1);
    expect(calls).toHaveLength(1);
  });
});
