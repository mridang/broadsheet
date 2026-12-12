import { beforeEach, describe, expect, it } from '@jest/globals';

import { DiversityService } from '@/domain/modules/diversity';
import type { Candidate } from '@/domain/modules/diversity';

let diversity: DiversityService;

beforeEach(() => {
  diversity = new DiversityService();
});

const candidate = (id: number, over: Partial<Candidate> = {}): Candidate => ({
  id,
  source: id,
  domain: `s${id}.test`,
  publisher: `s${id}`,
  topic: 'other',
  cluster: null,
  title: `t${id}`,
  followers: 100,
  ...over,
});

describe('DiversityService.diversify', () => {
  it('defers a second story from the same feed to the next block', () => {
    const list = [
      candidate(1, { source: 9 }),
      candidate(2, { source: 9 }),
      candidate(3),
    ];
    expect(diversity.diversify(list).map((c) => c.id)).toEqual([1, 3, 2]);
  });

  it('shows the same story (cluster or title) once', () => {
    const list = [
      candidate(1, { cluster: 5 }),
      candidate(2, { cluster: 5 }),
      candidate(3, { title: 't1' }),
    ];
    expect(diversity.diversify(list).map((c) => c.id)).toEqual([1]);
  });

  it('takes at most three of a topic in a block', () => {
    const list = [1, 2, 3, 4, 5].map((id) =>
      candidate(id, { topic: 'technology' }),
    );
    expect(diversity.diversify(list).map((c) => c.id)).toEqual([1, 2, 3, 4, 5]);
    const block = diversity.diversify([...list, candidate(6)]).slice(0, 4);
    expect(block.map((c) => c.id)).toEqual([1, 2, 3, 6]);
  });

  it('leads a block with small feeds when given slots', () => {
    const list = [candidate(1), candidate(2, { followers: 10 })];
    expect(diversity.diversify(list, 4).map((c) => c.id)).toEqual([2, 1]);
  });
});

describe('DiversityService.capSourceShare', () => {
  it('keeps a source to a tenth of a list of ten or more', () => {
    const list = [
      ...Array.from({ length: 3 }, (_, index) =>
        candidate(index + 1, { domain: 'big.test' }),
      ),
      ...Array.from({ length: 9 }, (_, index) => candidate(index + 10)),
    ];
    const capped = diversity.capSourceShare(list);
    expect(capped.filter((c) => c.domain === 'big.test')).toHaveLength(1);
    expect(diversity.capSourceShare(list.slice(0, 5))).toHaveLength(5);
  });
});
