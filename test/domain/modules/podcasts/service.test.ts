import { beforeEach, describe, expect, it } from '@jest/globals';

import { PodcastsService } from '@/domain/modules/podcasts';

let podcasts: PodcastsService;

beforeEach(() => {
  podcasts = new PodcastsService();
});

describe('podcastsFrom', () => {
  it('keeps the podcasts with a feed', () => {
    expect(
      podcasts.podcastsFrom({
        results: [
          {
            collectionName: 'Pod',
            artistName: 'A',
            feedUrl: 'https://p/feed',
            trackCount: 3,
            primaryGenreName: 'News',
          },
          { collectionName: 'No feed' },
        ],
      }),
    ).toEqual([
      {
        name: 'Pod',
        author: 'A',
        feed_url: 'https://p/feed',
        genre: 'News',
        episodes: 3,
      },
    ]);
  });

  it('finds none in an answer of another shape', () => {
    expect(podcasts.podcastsFrom(null)).toEqual([]);
    expect(podcasts.podcastsFrom({ results: 'x' })).toEqual([]);
  });
});
