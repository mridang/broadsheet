import { describe, expect, it } from '@jest/globals';

import { ClusterVectors } from '@/domain/modules/clustering';

const vectors = new ClusterVectors();

describe('ClusterVectors.embeddingText', () => {
  it('joins the title and the start of the summary', () => {
    expect(
      vectors.embeddingText({
        id: 1,
        source_id: 1,
        title: 'T',
        summary: 'x'.repeat(500),
        feed_title: null,
      }),
    ).toBe(`T\n${'x'.repeat(400)}`);
  });

  it('copes with neither', () => {
    expect(
      vectors.embeddingText({
        id: 1,
        source_id: 1,
        title: null,
        summary: null,
        feed_title: null,
      }),
    ).toBe('');
  });
});
