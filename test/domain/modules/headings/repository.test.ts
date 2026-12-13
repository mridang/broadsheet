import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { HeadingsRepository } from '@/domain/modules/headings';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let headings: HeadingsRepository;

beforeEach(() => {
  headings = new HeadingsRepository(
    createDatabase(sqliteD1(...APP_MIGRATIONS).d1),
  );
});

describe('addSection', () => {
  it('goes after its siblings when no position is given', async () => {
    const tech = await headings.addSection(1, 'Tech');
    const news = await headings.addSection(1, 'News');
    expect([tech.position, news.position]).toEqual([0, 1]);
  });
});

describe('listSections', () => {
  it('lists nested sections straight after their parent', async () => {
    const tech = await headings.addSection(1, 'Tech');
    const news = await headings.addSection(1, 'News');
    const ai = await headings.addSection(1, 'AI', undefined, tech.id);
    const listed = await headings.listSections(1);
    const order = listed.map((s) => s.id);
    expect(order).toEqual([tech.id, ai.id, news.id]);
  });
});

describe('canNestUnder', () => {
  it('refuses a section under itself or under one of its own children', async () => {
    const tech = await headings.addSection(1, 'Tech');
    const ai = await headings.addSection(1, 'AI', undefined, tech.id);
    expect(await headings.canNestUnder(1, tech.id, tech.id)).toBe(false);
    expect(await headings.canNestUnder(1, tech.id, ai.id)).toBe(false);
  });

  it('allows a section under another section of the same person', async () => {
    const tech = await headings.addSection(1, 'Tech');
    const news = await headings.addSection(1, 'News');
    expect(await headings.canNestUnder(1, news.id, tech.id)).toBe(true);
  });
});

describe('updateSection', () => {
  it('is undefined for a section that is not the person’s', async () => {
    const tech = await headings.addSection(1, 'Tech');
    expect(
      await headings.updateSection(2, tech.id, { name: 'Mine' }),
    ).toBeUndefined();
  });
});
