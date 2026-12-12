import { describe, expect, it } from '@jest/globals';

import { AudienceService } from '@/domain/modules/audience';

const audience = new AudienceService();

describe('AudienceService.notifies', () => {
  it.each([
    ['unread', -1, false],
    ['unread', -2, false],
    ['unread', 0, true],
    ['unread', 1, true],
    ['focus', 0, false],
    ['focus', 1, true],
  ] as const)(
    'under %s, a story scored %d notifies: %s',
    (filter, score, yes) => {
      expect(audience.notifies(filter, score)).toBe(yes);
    },
  );
});

describe('AudienceService.stillActive', () => {
  it.each([
    [undefined, true],
    ['2026-07-04', true],
    ['2026-07-03', false],
  ])('last seen %s is active on 2026-10-02: %s', (seen, yes) => {
    expect(audience.stillActive(seen, '2026-10-02')).toBe(yes);
  });
});
