import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { NoticesService } from '@/domain/modules/notices';
import { PushRepository, PushService } from '@/domain/modules/push';
import { CappedPost } from '@/domain/outbound/post';
import { PushToBrowsers } from '@/domain/workflows/push-to-browsers';
import { SendIssueReady } from '@/domain/workflows/send-issue-ready';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { answering, keys } from '../../helpers/notify';
import type { Database } from '@/domain/db/client';

let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

describe('SendIssueReady', () => {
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
    const sendIssueReady = new SendIssueReady(
      new PushToBrowsers(push, new CappedPost()),
      new NoticesService({ name: 'Broadsheet', url: 'https://paper.test' }),
    );
    // Newest first: down, gone, ok.
    const { fetcher, calls } = answering(500, 410, 201);
    expect(await sendIssueReady.run(env, 1, '2026-10-02', fetcher)).toEqual({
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
});
