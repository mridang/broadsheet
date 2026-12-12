import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { AgentService } from '@/domain/modules/agent';
import { ArchiveService } from '@/domain/modules/archive';
import {
  AnswerUnavailableError,
  InferenceService,
} from '@/domain/modules/inference';
import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { AnswerTurn } from '@/domain/workflows/answer-turn';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { Data } from '@/domain/services';
import type { Database } from '@/domain/db/client';
import type { ScrapedItem } from '@/domain/scraping/codec';
import type { AnswerModel } from '@/domain/modules/inference';

let db: Database;
let repo: Data;
let conversationId: number;
let rust: number;
let other: number;

const story = (over: Partial<ScrapedItem>): ScrapedItem => ({
  url: 'https://x/1',
  title: 'Untitled',
  source: 'LWN',
  favicon: '',
  summary: '',
  image: '',
  published_at: '',
  points: 0,
  ...over,
});

const turn = () =>
  new AnswerTurn(
    repo.assistant,
    repo.reading,
    repo.models.reading,
    new AgentService({ inference: new InferenceService() }),
    new ArchiveService(),
    repo.usage,
  );

const answering = (): AnswerModel => ({
  run: jest.fn<AnswerModel['run']>(async () => ({
    response: `Borrow checks [#${rust}] and [#${other}].`,
  })),
});

const failing = (): AnswerModel => ({
  run: jest.fn<AnswerModel['run']>(async () => {
    throw new Error('down');
  }),
});

beforeEach(async () => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
  repo = dataServices(db);
  const a = (await repo.models.feeds.addFeed(1, 'https://a.test/f'))!;
  const b = (await repo.models.feeds.addFeed(2, 'https://b.test/f'))!;
  await repo.models.reading.writeEdition(a.source_id, '2026-10-20', [
    story({ title: 'Rust borrow', body_text: 'rust borrow checker' }),
  ]);
  await repo.models.reading.writeEdition(b.source_id, '2026-10-21', [
    story({ url: 'https://x/2', title: 'Secret', body_text: 'rust private' }),
  ]);
  const rustArticles = await repo.articles.sourceArticles(
    a.source_id,
    '2026-10-20',
  );
  const otherArticles = await repo.articles.sourceArticles(
    b.source_id,
    '2026-10-21',
  );
  rust = rustArticles[0]!.id;
  other = otherArticles[0]!.id;
  const conversation = await repo.assistant.addConversation(1);
  conversationId = conversation.id;
});

describe('AnswerTurn', () => {
  it('returns the reply citing only the stories it was shown', async () => {
    const { reply } = await turn().answer(
      answering(),
      1,
      conversationId,
      'borrow',
      '2026-11-01',
    );
    expect(reply.citations).toEqual([rust]);
  });

  it('keeps the question and the answer as two turns', async () => {
    await turn().answer(answering(), 1, conversationId, 'borrow', '2026-11-01');
    const messages = await repo.assistant.listMessages(conversationId);
    expect(messages.map((m) => m.role)).toEqual(['user', 'assistant']);
  });

  it('titles the conversation by its first question', async () => {
    await turn().answer(answering(), 1, conversationId, 'borrow', '2026-11-01');
    const conversation = await repo.assistant.getConversation(
      1,
      conversationId,
    );
    expect(conversation?.title).toBe('borrow');
  });

  it('throws the model error when the model fails', async () => {
    await expect(
      turn().answer(failing(), 1, conversationId, 'borrow', '2026-11-01'),
    ).rejects.toBeInstanceOf(AnswerUnavailableError);
  });

  it('keeps no turn when the model fails', async () => {
    await turn()
      .answer(failing(), 1, conversationId, 'borrow', '2026-11-01')
      .catch(() => undefined);
    expect(await repo.assistant.listMessages(conversationId)).toEqual([]);
  });
});
