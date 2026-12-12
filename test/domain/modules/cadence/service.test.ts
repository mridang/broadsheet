import { describe, expect, it } from '@jest/globals';

import { CadenceService } from '@/domain/modules/cadence';

const cadence = new CadenceService();

describe('CadenceService.isDailyRun', () => {
  it.each([
    ['2026-11-01T06:00:00Z', true],
    ['2026-11-01T06:04:59Z', true],
    ['2026-11-01T06:05:00Z', false],
    ['2026-11-01T05:55:00Z', false],
    ['2026-11-01T18:00:00Z', false],
  ])('at %s is %s', (time, daily) => {
    expect(cadence.isDailyRun(Date.parse(time))).toBe(daily);
  });
});

describe('CadenceService.authPurgeTime', () => {
  it('gives the time in whole Unix seconds, rounded down', () => {
    expect(cadence.authPurgeTime(new Date('2026-11-08T13:35:00.999Z'))).toBe(
      Date.parse('2026-11-08T13:35:00Z') / 1000,
    );
  });
});

describe('CadenceService.importRetentionStart', () => {
  it('keeps a finished import for a week', () => {
    expect(
      cadence.importRetentionStart(new Date('2026-11-08T13:35:00Z')),
    ).toEqual(new Date('2026-11-01T13:35:00Z'));
  });
});
