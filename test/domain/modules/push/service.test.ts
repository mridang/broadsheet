import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { PushRepository, PushService } from '@/domain/modules/push';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let push: PushService;

beforeEach(() => {
  push = new PushService(
    new PushRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
  );
});

const browser = { endpoint: 'https://push.test/a', p256dh: 'k', auth: 'a' };

describe('PushService', () => {
  it('adds a browser, then moves a known endpoint to whoever posts it', async () => {
    const first = await push.add(1, browser);
    expect(first.created).toBe(true);
    const again = await push.add(2, { ...browser, auth: 'b' });
    expect(again).toMatchObject({
      created: false,
      subscription: { id: first.subscription.id, user_id: 2, auth: 'b' },
    });
    expect(await push.list(1)).toEqual([]);
  });

  it('removes only the person’s own, and forgets a gone endpoint', async () => {
    const { subscription } = await push.add(1, browser);
    expect(await push.remove(2, subscription.id)).toBe(false);
    expect(await push.remove(1, subscription.id)).toBe(true);
    await push.add(1, browser);
    await push.removeEndpoint(browser.endpoint);
    expect(await push.list(1)).toEqual([]);
  });
});
