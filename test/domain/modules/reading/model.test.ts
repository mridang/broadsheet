import { describe, expect, it } from '@jest/globals';

import { SavedNotes, StoryClock } from '@/domain/modules/reading/model';

describe('StoryClock', () => {
  const clock = new StoryClock();

  it('dates a story by its published time when it has one', () => {
    expect(
      clock.time({
        published_at: '2026-11-01T08:30:00Z',
        fetched_at: '2026-11-02 09:00:00',
      }),
    ).toBe(Date.parse('2026-11-01T08:30:00Z'));
  });

  it('falls back to the fetch time, read as UTC, when there is no published time', () => {
    expect(
      clock.time({ published_at: null, fetched_at: '2026-11-02 09:00:00' }),
    ).toBe(Date.parse('2026-11-02T09:00:00Z'));
  });

  it('is NaN when a story has neither time', () => {
    expect(clock.time({ published_at: null, fetched_at: null })).toBeNaN();
  });
});

describe('SavedNotes', () => {
  const notes = new SavedNotes();

  it('joins a note and quoted highlights, one part per line', () => {
    expect(notes.annotation('Check this', '["first","second"]')).toEqual({
      annotation: 'Note: Check this\nHighlights: "first"; "second"',
    });
  });

  it('gives no annotation when there is neither a note nor a highlight', () => {
    expect(notes.annotation(null, '[]')).toEqual({});
  });
});
