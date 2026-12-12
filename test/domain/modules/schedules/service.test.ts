import { describe, expect, it } from '@jest/globals';
import { formatEdition, hostOf } from '@/domain/render/tiers';

import { SchedulesService } from '@/domain/modules/schedules';
import { DEFAULT_PREFERENCES } from '@/domain/modules/preferences';
import { fixtureArticle } from '../../fixtures';

const NAMES_A_CUSTOM_TIME_PATTERN = /^Afternoon/u;

const schedules = new SchedulesService({ format: { hostOf, formatEdition } });

describe('isTimeZone', () => {
  it('knows an IANA zone and refuses a made-up one', () => {
    expect(schedules.isTimeZone('Europe/Helsinki')).toBe(true);
    expect(schedules.isTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('localTime', () => {
  const at = new Date('2026-11-01T06:45:00Z');

  it('reads the clock and calendar of a zone', () => {
    expect(schedules.localTime(at, 'Asia/Tokyo')).toEqual({
      date: '2026-11-01',
      minutes: 15 * 60 + 45,
      weekday: 'sun',
    });
  });

  it('crosses midnight backwards', () => {
    expect(schedules.localTime(at, 'America/Los_Angeles')).toMatchObject({
      date: '2026-10-31',
      weekday: 'sat',
    });
  });

  it('falls back to UTC for an unknown zone', () => {
    expect(schedules.localTime(at, 'Nowhere')).toMatchObject({
      minutes: 6 * 60 + 45,
    });
  });
});

describe('clockMinutes', () => {
  it.each([
    ['00:00', 0],
    ['07:15', 435],
    ['23:59', 1439],
  ])('reads %s', (t, m) => {
    expect(schedules.clockMinutes(t)).toBe(m);
  });

  it.each(['24:00', '7:15', 'morning'])('refuses %s', (t) => {
    expect(schedules.clockMinutes(t)).toBeUndefined();
  });
});

describe('preferredSlot', () => {
  it.each([
    ['auto', 'morning', 510],
    ['morning', 'morning', 510],
    ['afternoon', 'afternoon', 750],
    ['evening', 'evening', 1020],
    ['06:10', 'custom', 370],
  ])('reads %s', (time, slot, at) => {
    expect(schedules.preferredSlot(time)).toEqual({ slot, at });
  });
});

describe('slotsFor', () => {
  const prefs = (over: Partial<typeof DEFAULT_PREFERENCES>) => ({
    ...DEFAULT_PREFERENCES,
    ...over,
  });
  const names = (list: { slot: string }[]) => list.map((s) => s.slot);

  it('has one slot a day for a daily briefing', () => {
    expect(
      names(schedules.slotsFor(prefs({ briefing_time: 'evening' }), 'mon')),
    ).toEqual(['evening']);
  });

  it('adds the morning twice a day', () => {
    expect(
      names(
        schedules.slotsFor(
          prefs({
            briefing_frequency: 'twice_daily',
            briefing_time: 'evening',
          }),
          'mon',
        ),
      ),
    ).toEqual(['morning', 'evening']);
  });

  it('moves a morning preference to the afternoon twice a day', () => {
    expect(
      names(
        schedules.slotsFor(prefs({ briefing_frequency: 'twice_daily' }), 'mon'),
      ),
    ).toEqual(['morning', 'afternoon']);
  });

  it('has all three fixed slots three times a day', () => {
    expect(
      names(
        schedules.slotsFor(
          prefs({ briefing_frequency: 'thrice_daily' }),
          'mon',
        ),
      ),
    ).toEqual(['morning', 'afternoon', 'evening']);
  });

  it('comes weekly only on the chosen day', () => {
    const weekly = prefs({ briefing_frequency: 'weekly', briefing_day: 'fri' });
    expect(schedules.slotsFor(weekly, 'thu')).toEqual([]);
    expect(names(schedules.slotsFor(weekly, 'fri'))).toEqual(['morning']);
  });
});

describe('dueSlots', () => {
  const helsinki = { ...DEFAULT_PREFERENCES, timezone: 'Europe/Helsinki' };

  it('is due from five minutes before the slot on the reader’s clock', () => {
    expect(
      schedules.dueSlots(helsinki, new Date('2026-11-01T06:25:00Z')),
    ).toEqual([{ slot: 'morning', date: '2026-11-01' }]);
  });

  it('is not due earlier, or long after', () => {
    expect(
      schedules.dueSlots(helsinki, new Date('2026-11-01T06:24:00Z')),
    ).toEqual([]);
    expect(
      schedules.dueSlots(helsinki, new Date('2026-11-01T07:25:00Z')),
    ).toEqual([]);
  });

  it('is never due when the reader turned briefings off', () => {
    expect(
      schedules.dueSlots(
        { ...helsinki, briefing_enabled: false },
        new Date('2026-11-01T06:30:00Z'),
      ),
    ).toEqual([]);
  });
});

describe('currentSlot', () => {
  it.each([
    ['2026-11-01T07:00:00Z', 'morning'],
    ['2026-11-01T12:30:00Z', 'afternoon'],
    ['2026-11-01T18:00:00Z', 'evening'],
  ])('at %s is %s', (at, slot) => {
    expect(schedules.currentSlot(new Date(at), 'UTC')).toBe(slot);
  });
});

describe('briefingTitle', () => {
  it('names the slot and the day', () => {
    expect(schedules.briefingTitle('morning', 510, 'daily', '2026-11-01')).toBe(
      'Morning Daily Briefing — Sunday, November 1, 2026',
    );
  });

  it('names a custom time by its part of the day, and a weekly one', () => {
    expect(
      schedules.briefingTitle('custom', 1100, 'weekly', '2026-11-01'),
    ).toBe('Evening Weekly Briefing — Sunday, November 1, 2026');
    expect(
      schedules.briefingTitle('custom', 800, 'daily', '2026-11-01'),
    ).toMatch(NAMES_A_CUSTOM_TIME_PATTERN);
  });
});

describe('sqliteTime', () => {
  it('writes a moment as SQLite does', () => {
    expect(schedules.sqliteTime(new Date('2026-11-01T06:05:09.123Z'))).toBe(
      '2026-11-01 06:05:09',
    );
  });
});

describe('clusterEntries', () => {
  const a = (id: number, sourceId: number, clusterId: number | null) =>
    fixtureArticle({
      id,
      source_id: sourceId,
      cluster_id: clusterId,
      source: `S${sourceId}`,
      url: 'u',
    });

  it('counts the sources of a story and names the others', () => {
    const [first, , lone] = schedules.clusterEntries([
      a(1, 1, 9),
      a(2, 2, 9),
      a(3, 3, null),
    ]);
    expect(first).toMatchObject({ coverage: 2, also: ['S2'] });
    expect(lone).toMatchObject({ coverage: 1, also: [] });
  });
});
