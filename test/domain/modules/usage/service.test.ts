import { describe, expect, it } from '@jest/globals';

import { UsageService } from '@/domain/modules/usage';

const usage = new UsageService();

describe('day', () => {
  it('starts at midnight UTC and says how long until the next', () => {
    expect(usage.day(new Date('2026-11-01T23:59:00Z'))).toEqual({
      since: '2026-11-01 00:00:00',
      retryAfter: 60,
    });
  });
});
