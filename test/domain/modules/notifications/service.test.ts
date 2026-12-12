import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { NotificationsReadModel } from '@/domain/workflows/read-models/notifications';
import {
  NotificationsRepository,
  NotificationsService,
} from '@/domain/modules/notifications';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let notifications: NotificationsService;

beforeEach(() => {
  const database = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  notifications = new NotificationsService(
    new NotificationsRepository(database),
    { reads: new NotificationsReadModel(database) },
  );
});

describe('NotificationsService', () => {
  it('keeps a person’s rules apart and removes only their own', async () => {
    expect(await notifications.rules(1)).toEqual([]);
    const rule = await notifications.addRule(1, {
      kind: 'title',
      value: 'rust',
      is_regex: false,
      scope: 'all',
      channels: ['web'],
    });
    expect(rule).toMatchObject({ kind: 'title', value: 'rust' });
    expect(await notifications.ruleUserIds()).toEqual([1]);
    expect(await notifications.removeRule(2, rule!.id)).toBe(false);
    expect(await notifications.removeRule(1, rule!.id)).toBe(true);
  });

  it('notes the day a person was last seen', async () => {
    expect(await notifications.lastSeen(5)).toBeUndefined();
    await notifications.noteSeen(5, '2026-06-01');
    expect(await notifications.lastSeen(5)).toBe('2026-06-01');
  });
});
