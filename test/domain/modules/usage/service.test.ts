import { describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { UsageRepository } from '@/domain/modules/usage/repository';
import { UsageService } from '@/domain/modules/usage';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

const usage = new UsageService(
  new UsageRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
);

describe('day', () => {
  it('starts at midnight UTC and says how long until the next', () => {
    expect(usage.day(new Date('2026-11-01T23:59:00Z'))).toEqual({
      since: '2026-11-01 00:00:00',
      retryAfter: 60,
    });
  });
});
