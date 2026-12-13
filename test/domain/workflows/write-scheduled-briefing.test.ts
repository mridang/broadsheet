import { beforeEach, describe, expect, it } from '@jest/globals';
import {
  coverageBoost,
  formatEdition,
  hostOf,
  weight,
} from '@/domain/render/tiers';

import { BriefingService, StoryLength } from '@/domain/modules/briefing';
import { ComposerService } from '@/domain/modules/composer';
import { SchedulesService } from '@/domain/modules/schedules';
import { SectionsService } from '@/domain/modules/sections';
import { dataServices } from '@/domain/data';
import { createDatabase } from '@/domain/db/client';
import { BuildCandidates } from '@/domain/workflows/build-candidates';
import { GatherExtraSections } from '@/domain/workflows/gather-extra-sections';
import { ReadBriefingSources } from '@/domain/workflows/read-briefing-sources';
import { WriteScheduledBriefing } from '@/domain/workflows/write-scheduled-briefing';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { fixtureAi } from '../fixtures';
import type { Data } from '@/domain/data';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';

const STORES_A_COMPLETE_BRIEFING_PATTERN = /^Morning Daily Briefing — /u;

describe('WriteScheduledBriefing', () => {
  let db: Database;
  let repo: Data;
  let uid: number;
  let sourceId: number;
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const item = (n: number, over: Partial<ScrapedItem> = {}): ScrapedItem => ({
    url: `https://x.test/${n}`,
    title: `Story ${n}`,
    source: 'X',
    favicon: '',
    summary: `About story ${n}`,
    image: '',
    published_at: '',
    points: n,
    ...over,
  });

  /** A writer whose model answers with `response`, and the models it was asked for. */
  const writerAnswering = (response: string) => {
    const models: string[] = [];
    const ai = fixtureAi(async (model) => {
      models.push(model);
      return { response, usage: { total_tokens: 99 } };
    });
    const sections = new SectionsService();
    const { feeds, reading } = repo.models;
    const write = new WriteScheduledBriefing(
      new SchedulesService({ format: { hostOf, formatEdition } }),
      sections,
      new BriefingService({
        sections,
        scores: { weight, coverageBoost },
      }),
      new ComposerService({
        text: { words: (a) => new StoryLength().words(a), hostOf },
        ai: () => ai,
        sections,
        wait: async () => undefined,
      }),
      repo.preferences,
      new ReadBriefingSources(repo.subscriptions, feeds, repo.headings),
      feeds,
      repo.articles,
      repo.notes,
      new BuildCandidates(repo.filters, reading, repo.articles),
      new GatherExtraSections(sections, feeds, reading),
    );
    return { write, models };
  };

  beforeEach(async () => {
    db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
    repo = dataServices(db);
    const user = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
    uid = user.id;
    sourceId = (await repo.models.feeds.addFeed(
      uid,
      'https://x.test/rss',
      'X',
    ))!.source_id;
    await repo.models.reading.writeEdition(sourceId, today, [
      item(1),
      item(2),
      item(3),
    ]);
  });

  it('stores a complete briefing with its stories, sections and cost', async () => {
    const { write } = writerAnswering('Note.');
    const { briefing, replaced } = await write.run(uid, 'morning', today, now);
    expect(replaced).toBe(false);
    expect(briefing).toMatchObject({
      status: 'complete',
      summary: 'Note.',
      slot: 'morning',
      frequency: 'daily',
      tokens: 99,
    });
    expect(JSON.parse(briefing!.stories)).toHaveLength(3);
    expect(briefing!.title).toMatch(STORES_A_COMPLETE_BRIEFING_PATTERN);
  });

  it('replaces the briefing of the same slot and day', async () => {
    await writerAnswering('One.').write.run(uid, 'morning', today, now);
    const again = await writerAnswering('Two.').write.run(
      uid,
      'morning',
      today,
      now,
    );
    expect(again.replaced).toBe(true);
    const briefings = await repo.notes.listBriefings(uid, 10);
    expect(briefings.map((b) => b.summary)).toEqual(['Two.']);
  });

  it('stores a briefing the model could not write as failed', async () => {
    const { briefing } = await writerAnswering('').write.run(
      uid,
      'morning',
      today,
      now,
    );
    expect(briefing).toMatchObject({
      status: 'failed',
      error: 'Summary generation failed.',
    });
  });

  it('writes nothing with too few stories, without asking the model', async () => {
    await repo.models.reading.writeEdition(sourceId, today, [item(1)]);
    const { write, models } = writerAnswering('Note.');
    const result = await write.run(uid, 'morning', today, now);
    expect(result.briefing).toBeUndefined();
    expect(result.skipped).toBe('Too few stories.');
    expect(models).toEqual([]);
  });

  it('takes one story twice a day', async () => {
    await repo.models.reading.writeEdition(sourceId, today, [item(1)]);
    await repo.preferences.update(uid, { briefing_frequency: 'twice_daily' });
    const { briefing } = await writerAnswering('Note.').write.run(
      uid,
      'morning',
      today,
      now,
    );
    expect(briefing?.status).toBe('complete');
  });

  it('leaves out stories an earlier briefing in the window covered', async () => {
    await writerAnswering('One.').write.run(uid, 'morning', today, now);
    const { write, models } = writerAnswering('Two.');
    const result = await write.run(uid, 'evening', today, now);
    expect(result.skipped).toBe('Too few stories.');
    expect(models).toEqual([]);
  });

  it('reads only the chosen section’s feeds', async () => {
    const section = await repo.headings.addSection(uid, 'Tech');
    await repo.preferences.update(uid, {
      briefing_sources: `section:${section.id}`,
    });
    const result = await writerAnswering('Note.').write.run(
      uid,
      'morning',
      today,
      now,
    );
    expect(result.skipped).toBe('Too few stories.');
  });

  it('adds keyword stories under the reader’s own section', async () => {
    await repo.models.reading.writeEdition(sourceId, today, [
      item(5),
      item(6),
      item(7),
      item(1, { title: 'Quantum chips arrive', points: 0 }),
    ]);
    await repo.preferences.update(uid, { briefing_prompts: ['quantum'] });
    const { briefing } = await writerAnswering('Note.').write.run(
      uid,
      'morning',
      today,
      now,
    );
    expect(JSON.parse(briefing!.sections)).toContain('custom_1');
  });

  it('writes with the reader’s model', async () => {
    await repo.preferences.update(uid, {
      briefing_model: '@cf/google/gemma-3-12b-it',
    });
    const { write, models } = writerAnswering('Note.');
    await write.run(uid, 'morning', today, now);
    expect(models[0]).toBe('@cf/google/gemma-3-12b-it');
  });
});
