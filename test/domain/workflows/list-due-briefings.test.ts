import { afterEach, describe, expect, it } from '@jest/globals';

import { ListDueBriefings } from '@/domain/workflows/list-due-briefings';
import { standIn } from '../../helpers/workflow-double';
import type { EditionsService } from '@/domain/modules/editions';
import type { PreferencesService } from '@/domain/modules/preferences';
import type { SchedulesService } from '@/domain/modules/schedules';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';

/** The briefings written so far, as `user:slot:date`. */
const written = new Set<string>();

/** Lists the due briefings for readers 7 and 8, where 8 has briefings off. */
const listing = (): ListDueBriefings =>
  new ListDueBriefings(
    standIn<SubscriptionsService>({ readerIds: async () => [7, 8] }),
    standIn<PreferencesService>({
      all: async () => new Map([[8, { briefing_enabled: false }]]),
    }),
    standIn<SchedulesService>({
      dueSlots: (prefs: { briefing_enabled: boolean }) =>
        prefs.briefing_enabled
          ? [
              { slot: 'morning', date: '2026-11-01' },
              { slot: 'evening', date: '2026-11-01' },
            ]
          : [],
    }),
    standIn<EditionsService>({
      findBriefing: async (user: number, slot: string, date: string) =>
        written.has(`${user}:${slot}:${date}`) ? { id: 1 } : undefined,
    }),
  );

afterEach(() => {
  written.clear();
});

describe('ListDueBriefings', () => {
  it('lists the slots due for each reader with briefings on', async () => {
    expect(await listing().run(new Date())).toEqual([
      { user: 7, slot: 'morning', date: '2026-11-01' },
      { user: 7, slot: 'evening', date: '2026-11-01' },
    ]);
  });

  it('leaves out a slot already written', async () => {
    written.add('7:morning:2026-11-01');
    const due = await listing().run(new Date());
    expect(due.map((d) => d.slot)).toEqual(['evening']);
  });
});
