import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { z } from 'zod';

import { DAILY_LIMITS } from '@/domain/modules/usage';
import { createDatabase } from '@/domain/db/client';
import { ToolFailureError } from '@/domain/mcp/tool-failure';
import { callTool } from '@/domain/mcp/tool-calls';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';
import { fixtureUser } from '../../fixtures';
import type { Database } from '@/domain/db/client';
import type { ToolContext } from '@/domain/mcp/tool-context';
import type { ToolServices } from '@/domain/mcp/tool-services';
import type { AnswerModel } from '@/domain/modules/inference';
import type { ScrapedItem } from '@/domain/scraping/codec';

let db: Database;
let ctx: ToolContext;
let refresh: jest.Mock<ToolServices['refresh']>;

/** The context of a call by this person, with this model bound when there is one. */
const asCaller = (uid: number, model?: AnswerModel): ToolContext => ({
  user: fixtureUser({ id: uid }),
  services: { openDatabase: () => db, refresh, ...(model && { model }) },
});

/** A scraped story. */
const item = (url: string, title: string): ScrapedItem => ({
  url,
  title,
  source: 'a.test',
  image: '',
  favicon: '',
  summary: `${title} summary`,
  published_at: '2026-11-01T08:00:00Z',
  points: 1,
  body_text: `${title} body`,
});

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  const repo = dataServices(db);
  await repo.identity.upsertUser({ sub: 'g1', email: 'a@b.com' });
  await repo.identity.upsertUser({ sub: 'g2', email: 'c@d.com' });
  refresh = jest.fn<ToolServices['refresh']>();
  ctx = asCaller(1);
});

/** Run a tool by name with arguments parsed as `tools/call` would. */
async function run(name: string, args: Record<string, unknown> = {}) {
  const result = await callTool(
    ctx.user,
    { name, arguments: args },
    ctx.services,
  );
  if (result.isError) {
    throw new ToolFailureError(result.content[0]?.text ?? '');
  }
  return result.structuredContent;
}

/** Follow a feed for person 1 with one edition of stories. */
async function seed(): Promise<{ feedId: number; articleId: number }> {
  const repo = dataServices(db);
  const feed = (await repo.models.feeds.addFeed(1, 'https://a.test/feed'))!;
  await repo.models.reading.writeEdition(feed.source_id, '2026-11-01', [
    item('https://a.test/1', 'Rust ships'),
    item('https://a.test/2', 'Go ships'),
  ]);
  const [article] = await repo.models.feeds.searchArticles(1, {
    q: 'Rust',
    limit: 1,
  });
  return { feedId: feed.id, articleId: article!.id };
}

describe('ask_archive', () => {
  const answering = (response: unknown) => ({
    run: async () => ({ response }),
  });

  it('answers in a new conversation and keeps both turns', async () => {
    await seed();
    ctx = asCaller(1, answering('Rust shipped.'));
    const result = z
      .looseObject({
        conversation_id: z.string(),
        message: z.looseObject({ content: z.string() }),
      })
      .parse(
        await run('ask_archive', {
          question: 'What shipped?',
        }),
      );
    const messages = await dataServices(db).assistant.listMessages(
      Number(result.conversation_id),
    );
    expect([result.message.content, messages.length]).toEqual([
      'Rust shipped.',
      2,
    ]);
  });

  it("refuses another person's conversation", async () => {
    const theirs = await dataServices(db).assistant.addConversation(2);
    ctx = asCaller(1, answering('x'));
    await expect(
      run('ask_archive', { question: 'Hi', conversation_id: theirs.id }),
    ).rejects.toThrow('There is no such conversation.');
  });

  it('refuses once today’s assistant budget is used up', async () => {
    const repo = dataServices(db);
    for (let index = 0; index < DAILY_LIMITS.assistant; index++) {
      await repo.assistant.recordUsage(ctx.user.id, 'assistant');
    }
    ctx = asCaller(1, answering('x'));
    await expect(run('ask_archive', { question: 'Hi' })).rejects.toThrow(
      'You have used all your assistant questions for today.',
    );
  });

  it('says so when no model is bound', async () => {
    await expect(run('ask_archive', { question: 'Hi' })).rejects.toThrow(
      'The assistant could not answer just now.',
    );
  });

  it('refuses a blank question', async () => {
    await expect(run('ask_archive', { question: ' ' })).rejects.toThrow(
      'question: must not be blank.',
    );
  });
});
