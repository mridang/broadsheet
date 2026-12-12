import { describe, expect, it } from '@jest/globals';

import { EmbeddingsService } from '@/domain/modules/embeddings';

const vectors = new EmbeddingsService();

describe('EmbeddingsService.embeddingText', () => {
  it('joins the title and the start of the summary', () => {
    expect(
      vectors.embeddingText({
        id: 1,
        source_id: 1,
        title: 'T',
        summary: 'x'.repeat(500),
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
      }),
    ).toBe('');
  });
});
