import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { PushRepository, PushService } from '@/domain/modules/push';
import { CappedPost } from '@/domain/outbound/post';
import { PushToBrowsers } from '@/domain/workflows/push-to-browsers';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { answering, keys } from '../../helpers/notify';
import { captureLogs } from '../../helpers/logs';
import type { Database } from '@/domain/db/client';

captureLogs();
let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

describe('PushToBrowsers', () => {
  it('sends nothing without the VAPID keys', async () => {
    const { fetcher, calls } = answering();
    const pushes = new PushToBrowsers(
      new PushService(new PushRepository(db)),
      new CappedPost(),
    );
    const outcome = await pushes.run({}, 1, { title: 'T', body: 'B' }, fetcher);
    expect(outcome).toEqual({ sent: 0, failed: 0, removed: 0 });
    expect(calls).toEqual([]);
  });

  it('counts a browser whose keys cannot be used as failed', async () => {
    const { env } = await keys();
    const push = new PushService(new PushRepository(db));
    await push.add(1, {
      endpoint: 'https://push.example.com/x',
      p256dh: 'not base64!',
      auth: 'x',
    });
    const { fetcher, calls } = answering();
    const outcome = await new PushToBrowsers(push, new CappedPost()).run(
      env,
      1,
      { title: 'T', body: 'B' },
      fetcher,
    );
    expect(outcome).toMatchObject({ failed: 1 });
    expect(calls).toEqual([]);
  });
});
