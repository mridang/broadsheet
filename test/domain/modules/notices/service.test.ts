import { describe, expect, it } from '@jest/globals';

import { NoticesService } from '@/domain/modules/notices';

const notices = new NoticesService({
  name: 'Broadsheet',
  url: 'https://paper.test',
});

describe('NoticesService.issueReady', () => {
  it('opens that day’s paper', () => {
    expect(notices.issueReady('2026-11-01').url).toBe(
      'https://paper.test/edition/2026-11-01',
    );
  });
});

describe('NoticesService.briefingReady', () => {
  it('names the briefing and opens it', () => {
    expect(notices.briefingReady(4, 'Morning Daily Briefing')).toMatchObject({
      title: 'Broadsheet',
      body: 'Morning Daily Briefing is ready.',
      tag: 'briefing-4',
      url: 'https://paper.test/api/editions/self/briefings/4',
    });
  });
});

describe('NoticesService.storyReady', () => {
  it('is titled with the feed and opens the story', () => {
    expect(
      notices.storyReady('Feed', { id: 7, headline: 'Rust news' }),
    ).toEqual({
      title: 'Feed',
      body: 'Rust news',
      tag: 'story-7',
      url: 'https://paper.test/article/7',
    });
  });
});
