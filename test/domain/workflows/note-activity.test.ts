import { describe, expect, it } from '@jest/globals';

import { NotificationsReadModel } from '@/domain/workflows/read-models/notifications';
import { NoteActivity } from '@/domain/workflows/note-activity';
import {
  NotificationsRepository,
  NotificationsService,
} from '@/domain/modules/notifications';
import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';

describe('NoteActivity', () => {
  it('notes the day once per isolate, and again the next day', async () => {
    const db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    const notifications = new NotificationsService(
      new NotificationsRepository(db),
      { reads: new NotificationsReadModel(db) },
    );
    const noteActivity = new NoteActivity(notifications);
    const day = new Date('2026-10-02T09:00:00Z');
    expect(await noteActivity.run(41, day)).toBe(true);
    expect(await noteActivity.run(41, new Date('2026-10-02T18:00:00Z'))).toBe(
      false,
    );
    expect(await noteActivity.run(41, new Date('2026-10-03T01:00:00Z'))).toBe(
      true,
    );
    expect(await notifications.lastSeen(41)).toBe('2026-10-03');
  });
});
