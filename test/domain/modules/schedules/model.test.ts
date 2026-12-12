import { describe, expect, it } from '@jest/globals';

import { LOOKBACK_HOURS } from '@/domain/modules/schedules/model';
import type { BriefingFrequency } from '@/domain/modules/schedules/model';
import type { Preferences } from '@/domain/modules/preferences';

describe('schedules model', () => {
  it('takes each briefing frequency exactly as the preferences module names it', () => {
    const fromPreferences: Preferences['briefing_frequency'] = 'weekly';
    const copied: BriefingFrequency = fromPreferences;
    const back: Preferences['briefing_frequency'] = copied;
    expect(Object.keys(LOOKBACK_HOURS)).toContain(back);
  });

  it('sets a look-back for every frequency', () => {
    expect(new Set(Object.keys(LOOKBACK_HOURS))).toEqual(
      new Set(['daily', 'twice_daily', 'thrice_daily', 'weekly']),
    );
  });
});
