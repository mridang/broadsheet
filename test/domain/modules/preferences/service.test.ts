import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import {
  DEFAULT_PREFERENCES,
  PreferencesRepository,
  PreferencesService,
} from '@/domain/modules/preferences';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let preferences: PreferencesService;

beforeEach(() => {
  preferences = new PreferencesService(
    new PreferencesRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
  );
});

describe('PreferencesService', () => {
  it('gives the defaults to someone who changed nothing', async () => {
    expect(await preferences.get(1)).toEqual(DEFAULT_PREFERENCES);
  });

  it('keeps a change and the defaults beside it', async () => {
    await preferences.update(1, { cluster_mode: 'title' });
    await preferences.update(1, { briefing_story_count: 15 });
    expect(await preferences.get(1)).toEqual({
      ...DEFAULT_PREFERENCES,
      cluster_mode: 'title',
      briefing_story_count: 15,
    });
    expect(await preferences.get(2)).toEqual(DEFAULT_PREFERENCES);
  });

  it('lists everyone who changed a preference', async () => {
    await preferences.update(3, { mark_read_on_open: false });
    const all = await preferences.all();
    expect([...all.keys()]).toEqual([3]);
    expect(all.get(3)?.mark_read_on_open).toBe(false);
  });
});
