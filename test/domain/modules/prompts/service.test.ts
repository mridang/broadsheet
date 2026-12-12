import { beforeEach, describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { budget } from '@/domain/api/usage';
import { dataServices } from '@/domain/data';
import { createDatabase } from '@/domain/db/client';
import { PROMPT_MODEL, PromptsService } from '@/domain/modules/prompts';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { fixtureAi } from '../../fixtures';
import type { Data } from '@/domain/data';
import type { ScrapedItem } from '@/domain/scraping/codec';

const DAY = '2026-11-01';

const item = (n: number): ScrapedItem => ({
  url: `https://x.test/${n}`,
  title: `Story ${n}`,
  source: 'X',
  favicon: '',
  summary: n % 2 ? 'About Rust' : 'About cats',
  image: '',
  published_at: '',
  points: 0,
});

let repo: Data;
let uid: number;
let feedId: number;

/**
 * The service over the test database, with the model answering each question
 * by `answer`. The model's calls are kept in `models` and `questions`.
 */
const prompts = (
  answer: (question: string) => { response: string } = (question) => ({
    response: question.includes('Rust') ? 'Yes.' : 'No',
  }),
) => {
  const models: string[] = [];
  const questions: string[] = [];
  const ai = fixtureAi(async (model, input) => {
    const question = z
      .looseObject({
        messages: z.array(z.looseObject({ content: z.string() })),
      })
      .parse(input).messages[1]!.content;
    models.push(model);
    questions.push(question);
    return answer(question);
  });
  const service = new PromptsService({
    ai: () => ai,
    usage: {
      remaining: async (userId) => {
        const quota = await budget(repo, userId, 'classifier');
        return quota.remaining;
      },
      record: async (userId) =>
        repo.assistant.recordUsage(userId, 'classifier'),
    },
    feeds: repo.models.feeds,
    scores: repo.filters,
  });
  return { service, models, questions };
};

beforeEach(async () => {
  repo = dataServices(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));
  const owner = await repo.identity.upsertUser({ sub: 'g', email: 'a@b.c' });
  uid = owner.id;
  const feed = (await repo.models.feeds.addFeed(
    uid,
    'https://x.test/rss',
    'X',
  ))!;
  feedId = feed.id;
  await repo.models.reading.writeEdition(feed.source_id, DAY, [
    item(1),
    item(2),
  ]);
});

describe('PromptsService', () => {
  describe('promptQuestion', () => {
    it('names what the reader asked for and the story', () => {
      const { service } = prompts();
      const question = service.promptQuestion('rust news', {
        title: 'T',
        summary: 'S',
      });
      expect(question).toContain('rust news');
      expect(question).toContain('T\nS');
    });

    it('sends at most 600 characters of the summary', () => {
      const { service } = prompts();
      const question = service.promptQuestion('p', {
        title: '',
        summary: 'x'.repeat(900),
      });
      expect(question).toContain('x'.repeat(600));
      expect(question).not.toContain('x'.repeat(601));
    });
  });

  describe('readAnswer', () => {
    it.each([
      [{ response: 'Yes' }, true],
      [{ response: ' yes, it does' }, true],
      [{ response: 'No.' }, false],
      [{ response: 'Maybe' }, undefined],
      [{}, undefined],
      [null, undefined],
    ])('reads %j as %j', (out, matched) => {
      expect(prompts().service.readAnswer(out)).toBe(matched);
    });
  });

  describe('scorePrompts', () => {
    it('asks nothing without prompt classifiers', async () => {
      const { service, questions } = prompts();
      expect(await service.scorePrompts(uid, DAY)).toBe(0);
      expect(questions).toEqual([]);
    });

    it('asks the model about each story and keeps the matches', async () => {
      const { service, models } = prompts();
      const { classifier } = await repo.filters.addClassifier(uid, {
        kind: 'prompt',
        value: 'systems languages',
        score: 1,
      });
      expect(await service.scorePrompts(uid, DAY)).toBe(2);
      expect(models).toEqual([PROMPT_MODEL, PROMPT_MODEL]);
      const matches = await repo.filters.promptMatches(uid);
      expect([...matches.values()]).toEqual([new Set([classifier.id])]);
    });

    it('asks about a story once', async () => {
      const { service, questions } = prompts();
      await repo.filters.addClassifier(uid, {
        kind: 'prompt',
        value: 'p',
        score: 1,
      });
      await service.scorePrompts(uid, DAY);
      questions.length = 0;
      expect(await service.scorePrompts(uid, DAY)).toBe(0);
      expect(questions).toEqual([]);
    });

    it('asks again about a story the model gave no answer for', async () => {
      await repo.filters.addClassifier(uid, {
        kind: 'prompt',
        value: 'p',
        score: 1,
      });
      await prompts(() => ({ response: '?' })).service.scorePrompts(uid, DAY);
      expect(await prompts().service.scorePrompts(uid, DAY)).toBe(2);
    });

    it('keeps going when the model fails', async () => {
      await repo.filters.addClassifier(uid, {
        kind: 'prompt',
        value: 'p',
        score: 1,
      });
      const { service } = prompts(() => {
        throw new Error('down');
      });
      expect(await service.scorePrompts(uid, DAY)).toBe(2);
      const matches = await repo.filters.promptMatches(uid);
      expect(matches.size).toBe(0);
    });

    it('asks nothing about stories outside the prompt’s feed', async () => {
      const { service, questions } = prompts();
      await repo.filters.addClassifier(uid, {
        kind: 'prompt',
        value: 'p',
        score: 1,
        scope_feed_id: feedId + 1,
      });
      expect(await service.scorePrompts(uid, DAY)).toBe(0);
      expect(questions).toEqual([]);
    });

    it('stops at the daily budget', async () => {
      for (let index = 0; index < 499; index++) {
        await repo.assistant.recordUsage(uid, 'classifier');
      }
      await repo.filters.addClassifier(uid, {
        kind: 'prompt',
        value: 'p',
        score: 1,
      });
      expect(await prompts().service.scorePrompts(uid, DAY)).toBe(1);
    });
  });
});
