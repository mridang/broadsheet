import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { NotesRepository } from '@/domain/modules/notes';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let notes: NotesRepository;

beforeEach(() => {
  notes = new NotesRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));
});

const briefing = (
  userId: number,
  slot: string,
  localDate: string,
  title: string,
) => ({
  user_id: userId,
  slot,
  local_date: localDate,
  frequency: 'daily',
  period_start: `${localDate}T00:00:00Z`,
  title,
  status: 'ready',
  stories: '[1]',
  sections: '[]',
});

describe('saveBriefing', () => {
  it('replaces the briefing written for the same slot and day', async () => {
    await notes.saveBriefing(briefing(1, 'morning', '2026-12-13', 'First'));
    await notes.saveBriefing(briefing(1, 'morning', '2026-12-13', 'Second'));
    const rows = await notes.listBriefings(1, 10);
    expect(rows.map((r) => r.title)).toEqual(['Second']);
  });
});

describe('findBriefing', () => {
  it('returns the briefing for its slot and day only', async () => {
    await notes.saveBriefing(briefing(1, 'morning', '2026-12-13', 'Note'));
    const found = await notes.findBriefing(1, 'morning', '2026-12-13');
    expect(found?.title).toBe('Note');
    expect(
      await notes.findBriefing(1, 'evening', '2026-12-13'),
    ).toBeUndefined();
    expect(
      await notes.findBriefing(1, 'morning', '2026-12-14'),
    ).toBeUndefined();
  });
});

describe('listBriefings', () => {
  it('lists one person newest first and pages with before', async () => {
    const first = await notes.saveBriefing(
      briefing(1, 'morning', '2026-12-12', 'A'),
    );
    await notes.saveBriefing(briefing(1, 'morning', '2026-12-13', 'B'));
    await notes.saveBriefing(briefing(2, 'morning', '2026-12-13', 'Other'));
    const all = await notes.listBriefings(1, 10);
    expect(all.map((r) => r.title)).toEqual(['B', 'A']);
    const older = await notes.listBriefings(1, 10, all[0]!.id);
    expect(older.map((r) => r.id)).toEqual([first.id]);
  });
});

describe('briefedSince', () => {
  it('leaves out the slot and day being written again', async () => {
    await notes.saveBriefing(briefing(1, 'morning', '2026-12-12', 'Old'));
    await notes.saveBriefing(briefing(1, 'evening', '2026-12-13', 'Same'));
    const covered = await notes.briefedSince(1, '2000-01-01 00:00:00', {
      slot: 'evening',
      date: '2026-12-13',
    });
    expect(covered).toEqual(['[1]']);
  });
});
