import { describe, expect, it } from '@jest/globals';

import { collect, sectionTree } from '@/domain/mcp/tools/support';
import type { Section } from '@/domain/modules/headings';

describe('collect', () => {
  const rows = Array.from({ length: 250 }, (_, index) => ({ id: 250 - index }));
  const fetch = async (before: number | undefined, limit: number) =>
    rows
      .filter((r) => before === undefined || r.id < before)
      .slice(0, limit + 1);

  it('reads past batches until the page is full', async () => {
    const { items, next } = await collect(fetch, (r) => r.id % 50 === 0, 3);
    expect([items.map((r) => r.id), next]).toEqual([[250, 200, 150], 150]);
  });

  it('says nothing follows once the rows run out', async () => {
    const { next } = await collect(fetch, (r) => r.id === 1, 5);
    expect(next).toBeUndefined();
  });
});

describe('sectionTree', () => {
  const section = (id: number, parent: number | null): Section => ({
    id,
    user_id: 1,
    name: `Section ${id}`,
    position: 0,
    parent_id: parent,
    icon: null,
    auto_mark_read_days: null,
    created_at: null,
  });

  it('gathers every nested section, whatever order they are listed in', () => {
    const sections = [
      section(3, 2),
      section(2, 1),
      section(1, null),
      section(4, null),
      section(5, 4),
    ];
    expect([...sectionTree(sections, 1)].toSorted((a, b) => a - b)).toEqual([
      1, 2, 3,
    ]);
  });

  it('follows a chain listed bottom-up to its end', () => {
    const sections = Array.from({ length: 5 }, (_, index) =>
      section(14 - index, 13 - index),
    );
    expect([...sectionTree(sections, 10)].toSorted((a, b) => a - b)).toEqual([
      10, 11, 12, 13, 14,
    ]);
  });

  it('holds only the root when it has no children', () => {
    expect([...sectionTree([section(1, null), section(2, 1)], 2)]).toEqual([2]);
  });
});
