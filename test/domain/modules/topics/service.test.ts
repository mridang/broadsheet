import { describe, expect, it } from '@jest/globals';

import { TOPICS, TopicsService } from '@/domain/modules/topics';

const HAS_UNIQUE_IDS_AND_PATTERN = /^[a-z]+$/u;

const topics = new TopicsService();

describe('TOPICS', () => {
  it('has unique ids and valid starter feeds', () => {
    expect(new Set(TOPICS.map((t) => t.id)).size).toBe(TOPICS.length);
    for (const topic of TOPICS) {
      expect(topic.id).toMatch(HAS_UNIQUE_IDS_AND_PATTERN);
      expect(topic.feeds.length).toBeGreaterThan(0);
      for (const feed of topic.feeds) {
        expect(new URL(feed.url).protocol).toBe('https:');
      }
    }
  });
});

describe('TopicsService', () => {
  it('finds a topic by id', () => {
    expect(topics.byId('technology')?.name).toBe('Technology');
  });
  it('is undefined for an unknown id', () => {
    expect(topics.byId('nope')).toBeUndefined();
  });
});
