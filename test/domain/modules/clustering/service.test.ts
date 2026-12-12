import { describe, expect, it } from '@jest/globals';

import {
  CLUSTER_TTL_DAYS,
  ClusteringService,
  LOOKBACK_DAYS,
  MAX_CLUSTER,
} from '@/domain/modules/clustering';
import { MIN_TITLE_LENGTH, TitlesService } from '@/domain/modules/titles';

const clustering = new ClusteringService({
  titles: new TitlesService(),
  minTitleLength: MIN_TITLE_LENGTH,
});

describe('ClusteringService.cosine', () => {
  it('is 1 for the same direction', () => {
    expect(clustering.cosine([1, 2], [2, 4])).toBeCloseTo(1);
  });

  it('is 0 for orthogonal vectors', () => {
    expect(clustering.cosine([1, 0], [0, 1])).toBe(0);
  });

  it('is 0 when a vector is all zeros', () => {
    expect(clustering.cosine([0, 0], [1, 1])).toBe(0);
  });
});

const QUAKE = 'Powerful earthquake strikes coastal city overnight';

describe('ClusteringService.clusterGroups', () => {
  it('joins the same headline from two sources without embeddings', () => {
    expect(
      clustering.clusterGroups([
        { id: 1, source_id: 1, title: QUAKE },
        { id: 2, source_id: 2, title: `${QUAKE}!` },
        { id: 3, source_id: 3, title: 'Local team wins the cup final' },
      ]),
    ).toEqual([[1, 2]]);
  });

  it('folds a same-source copy with the same headline into the cluster', () => {
    expect(
      clustering.clusterGroups([
        { id: 1, source_id: 1, title: QUAKE },
        { id: 2, source_id: 1, title: QUAKE },
        { id: 3, source_id: 2, title: QUAKE },
      ]),
    ).toEqual([[1, 2, 3]]);
  });

  it('keeps the same headline twice from one source alone', () => {
    expect(
      clustering.clusterGroups([
        { id: 1, source_id: 1, title: QUAKE },
        { id: 2, source_id: 1, title: QUAKE },
      ]),
    ).toEqual([]);
  });

  it('ignores an exact match on a headline too short to tell', () => {
    expect(
      clustering.clusterGroups([
        { id: 1, source_id: 1, title: 'Updates' },
        { id: 2, source_id: 2, title: 'Updates' },
      ]),
    ).toEqual([]);
  });

  it('joins headlines that share most of their words across sources', () => {
    expect(
      clustering.clusterGroups([
        {
          id: 1,
          source_id: 1,
          title: 'Apple unveils new iPhone camera battery design',
        },
        {
          id: 2,
          source_id: 2,
          title: 'Apple unveils iPhone with new camera and battery',
        },
      ]),
    ).toEqual([[1, 2]]);
  });

  it('does not join a fuzzy match from one source', () => {
    expect(
      clustering.clusterGroups([
        {
          id: 1,
          source_id: 1,
          title: 'Apple unveils new iPhone camera battery design',
        },
        {
          id: 2,
          source_id: 1,
          title: 'Apple unveils iPhone with new camera and battery',
        },
      ]),
    ).toEqual([]);
  });

  it('joins close embeddings whose headlines share enough words', () => {
    expect(
      clustering.clusterGroups([
        {
          id: 1,
          source_id: 1,
          title: 'Central bank raises interest rates sharply amid inflation',
          vector: [1, 0],
        },
        {
          id: 2,
          source_id: 2,
          title: 'Rates rise again as central bank fights inflation pressure',
          vector: [0.99, 0.05],
        },
      ]),
    ).toEqual([[1, 2]]);
  });

  it('refuses close embeddings whose headlines share too little', () => {
    expect(
      clustering.clusterGroups([
        {
          id: 1,
          source_id: 1,
          title: 'Central bank raises rates',
          vector: [1, 0],
        },
        {
          id: 2,
          source_id: 2,
          title: 'Markets tumble on the news',
          vector: [1, 0],
        },
      ]),
    ).toEqual([]);
  });

  it('refuses embeddings below the threshold', () => {
    const items = [
      {
        id: 1,
        source_id: 1,
        title: 'Central bank raises interest rates sharply amid inflation',
        vector: [1, 0],
      },
      {
        id: 2,
        source_id: 2,
        title: 'Rates rise again as central bank fights inflation pressure',
        vector: [1, 1],
      },
    ];
    expect(clustering.clusterGroups(items, 0.9)).toEqual([]);
    expect(clustering.clusterGroups(items, 0.7)).toEqual([[1, 2]]);
  });

  it('leaves out the words of the feed’s own name', () => {
    expect(
      clustering.clusterGroups([
        {
          id: 1,
          source_id: 1,
          title: 'Daily Planet Daily Planet news roundup today',
          feed_title: 'Daily Planet',
        },
        {
          id: 2,
          source_id: 2,
          title: 'Daily Planet weather roundup sport today',
          feed_title: 'Daily Planet',
        },
      ]),
    ).toEqual([]);
  });

  it(`holds at most ${MAX_CLUSTER} stories in one cluster`, () => {
    const many = Array.from({ length: MAX_CLUSTER + 3 }, (_, index) => ({
      id: index + 1,
      source_id: index + 1,
      title: QUAKE,
    }));
    const groups = clustering.clusterGroups(many);
    expect(groups[0]).toHaveLength(MAX_CLUSTER);
    expect(groups.every((g) => g.length <= MAX_CLUSTER)).toBe(true);
  });
});

describe('ClusteringService.daysBefore', () => {
  it('steps back across a month', () => {
    expect(clustering.daysBefore('2026-11-02', LOOKBACK_DAYS)).toBe(
      '2026-10-28',
    );
  });

  it('steps forward for a negative count, past the time clusters are kept', () => {
    expect(clustering.daysBefore('2026-11-01', -CLUSTER_TTL_DAYS - 1)).toBe(
      '2026-11-16',
    );
  });
});
