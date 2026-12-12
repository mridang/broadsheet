import { beforeEach, describe, expect, it } from '@jest/globals';

import { z } from 'zod';
import { createDatabase } from '@/domain/db/client';
import { WebhooksRepository, WebhooksService } from '@/domain/modules/webhooks';
import { CappedPost } from '@/domain/outbound/post';
import { DeliverWebhooks } from '@/domain/workflows/deliver-webhooks';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { answering } from '../../helpers/notify';
import type { Database } from '@/domain/db/client';

const POSTS_THE_SIGNED_EVENT_PATTERN = /^sha256=[0-9a-f]{64}$/u;

let db: Database;
let hooks: WebhooksService;
let deliver: DeliverWebhooks;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  hooks = new WebhooksService(new WebhooksRepository(db));
  deliver = new DeliverWebhooks(hooks, new CappedPost());
});

describe('DeliverWebhooks', () => {
  it('posts the signed event to the hooks that want it', async () => {
    await hooks.add(1, 'https://hooks.example.com/save', ['save'], 'shh');
    await hooks.add(1, 'https://hooks.example.com/like', ['like'], 'shh');
    const { fetcher, calls } = answering(204);
    const at = new Date('2026-10-02T08:00:00.123Z');
    expect(
      await deliver.run(1, 'save', { article_id: '7' }, fetcher, () => at),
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
    await hooks.add(1, 'https://hooks.example.com/x', ['like'], 's');
    const { fetcher } = answering(500);
    expect(await deliver.run(1, 'like', {}, fetcher)).toBe(0);
  });
});
