import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { WebhooksRepository, WebhooksService } from '@/domain/modules/webhooks';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let hooks: WebhooksService;

beforeEach(() => {
  hooks = new WebhooksService(
    new WebhooksRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
  );
});

describe('WebhooksService', () => {
  it('keeps the events and finds the hooks that want one', async () => {
    const save = await hooks.add(1, 'https://h.test/1', ['save'], 's');
    await hooks.add(1, 'https://h.test/2', ['like'], 's');
    expect(save.events).toEqual(['save']);
    const wanting = await hooks.forEvent(1, 'save');
    expect(wanting.map((h) => h.url)).toEqual(['https://h.test/1']);
    expect(await hooks.forEvent(2, 'save')).toEqual([]);
  });

  it('removes only the person’s own', async () => {
    const hook = await hooks.add(1, 'https://h.test/1', ['save'], 's');
    expect(await hooks.remove(2, hook.id)).toBe(false);
    expect(await hooks.remove(1, hook.id)).toBe(true);
    expect(await hooks.list(1)).toEqual([]);
  });
});
