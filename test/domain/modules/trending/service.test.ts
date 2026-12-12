import { beforeEach, describe, expect, it } from '@jest/globals';

import { MAX_READ_SECONDS as READING_MAX_READ_SECONDS } from '@/domain/modules/reading';
import { MAX_READ_SECONDS, TrendingService } from '@/domain/modules/trending';

let trending: TrendingService;

beforeEach(() => {
  trending = new TrendingService();
});

const activity = (seconds: number[], savers = 0, words = 0) => ({
  id: 1,
  seconds,
  savers,
  words,
});

describe('TrendingService.rank', () => {
  it('ranks well read by readers, then seconds, from two readers', () => {
    expect(trending.rank('reads', activity([5]))).toBeUndefined();
    expect(trending.rank('reads', activity([5, 9999]))).toEqual({
      id: 1,
      count: 2,
      keys: [2, 1205],
    });
  });

  it('ranks read time by seconds of reads of three seconds or more', () => {
    expect(trending.rank('read_time', activity([2, 40]))).toBeUndefined();
    expect(trending.rank('read_time', activity([3, 40, 1]))).toMatchObject({
      count: 43,
    });
  });

  it('ranks long reads by the second-deepest read of a long story', () => {
    expect(
      trending.rank('long_reads', activity([300, 300], 0, 599)),
    ).toBeUndefined();
    expect(
      trending.rank('long_reads', activity([300, 44, 46], 0, 700)),
    ).toEqual({
      id: 1,
      count: 2,
      keys: [46, 2],
    });
  });

  it('ranks good reads with a save first, or four deep readers', () => {
    expect(
      trending.rank('good_reads', activity([30, 30], 0, 300)),
    ).toBeUndefined();
    expect(
      trending.rank('good_reads', activity([30, 31], 1, 300))?.keys,
    ).toEqual([1, 30, 2]);
    expect(
      trending.rank('good_reads', activity([30, 30, 30, 30], 0, 300))?.keys,
    ).toEqual([0, 30, 4]);
    expect(
      trending.rank('good_reads', activity([30, 30], 1, 249)),
    ).toBeUndefined();
  });

  it('ranks saves by savers, from two', () => {
    expect(trending.rank('saves', activity([], 1))).toBeUndefined();
    expect(trending.rank('saves', activity([], 2))).toMatchObject({ count: 2 });
  });
});

describe('TrendingService.byRank', () => {
  it('sorts by each key, then the newer story', () => {
    const list = [
      { id: 1, count: 2, keys: [2, 10] },
      { id: 2, count: 2, keys: [2, 10] },
      { id: 3, count: 3, keys: [3, 0] },
    ];
    expect(
      list.toSorted((a, b) => trending.byRank(a, b)).map((r) => r.id),
    ).toEqual([3, 2, 1]);
  });
});

describe('TrendingService.neededSeconds', () => {
  it('asks a quarter of the reading time, from 45 seconds to 3 minutes', () => {
    expect(trending.neededSeconds(600)).toBe(45);
    expect(trending.neededSeconds(2400)).toBe(150);
    expect(trending.neededSeconds(100_000)).toBe(180);
  });
});

describe('TrendingService titleKey, domainOf and topicOf', () => {
  it('folds a title, a site and a topic as NewsBlur does', () => {
    expect(trending.titleKey(' Anthropic-backed  AI: news! ')).toBe(
      'anthropic backed ai news',
    );
    expect(trending.domainOf('https://www.Example.com/feed')).toBe(
      'example.com',
    );
    expect(trending.domainOf('example.org/rss')).toBe('example.org');
    expect(trending.domainOf('::')).toBe('');
    expect(trending.topicOf('New AI software')).toBe('technology');
    expect(trending.topicOf('A quiet day')).toBe('other');
  });
});

describe('TrendingService.decayWeight', () => {
  it('weighs follows by age as NewsBlur’s tables do', () => {
    expect(trending.decayWeight(7, 0)).toBe(1);
    expect(trending.decayWeight(7, 6)).toBeCloseTo(0.2, 10);
    expect(trending.decayWeight(7, 7)).toBe(0);
    expect(trending.decayWeight(30, 29)).toBeCloseTo(0.03, 10);
    expect(trending.decayWeight(1, 0)).toBe(1);
    expect(trending.decayWeight(14, 13)).toBeCloseTo(0.03);
    expect(trending.decayWeight(14, 20)).toBe(0);
  });
});

describe('MAX_READ_SECONDS', () => {
  it('matches the cap the reading module puts on one read', () => {
    expect(MAX_READ_SECONDS).toBe(READING_MAX_READ_SECONDS);
  });
});
