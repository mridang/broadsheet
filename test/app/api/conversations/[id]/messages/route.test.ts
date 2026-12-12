import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';

import { DAILY_LIMITS } from '@/domain/modules/usage';
import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { SESSION_COOKIE } from '@/domain/auth/app';
import { APP_MIGRATIONS } from '../../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../../helpers/db/sqlite-d1';
import {
  SESSION_SECRET,
  tokenFor,
} from '../../../../../domain/auth/auth-test-kit';
import type { Database } from '@/domain/db/client';

const { POST } = await import('@/app/api/conversations/[id]/messages/route');

let restore: () => void;
let db: Database;
let story: number;
let conversation: number;
/** The Cookie header of the signed-in caller; empty for a signed-out one. */
interface CallerCookie {
  [name: string]: string;
}
let auth: CallerCookie;
let run: jest.Mock<(...args: unknown[]) => Promise<object>>;

async function cookieFor(uid: number): Promise<Record<string, string>> {
  return {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: uid })}`,
  };
}

/** Person 7 follows a source with a story about rust, and has a conversation. */
beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  run = jest.fn(async () => ({ response: `Rust is safe [#${story}].` }));
  restore = installCloudflareContext(made.d1, {
    SESSION_SECRET,
    AI: { run },
  });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  db = createDatabase(made.d1);
  const repo = dataServices(db);
  const { source_id } = (await repo.models.feeds.addFeed(
    7,
    'https://a.test/f',
  ))!;
  await repo.models.reading.writeEdition(source_id, '2026-10-20', [
    {
      url: 'https://x/1',
      title: 'Rust',
      source: 'x',
      favicon: '',
      summary: '',
      image: '',
      published_at: '',
      points: 0,
      body_text: 'Rust is memory safe.',
    },
  ]);
  const sourced = await repo.articles.sourceArticles(source_id, '2026-10-20');
  story = sourced[0]!.id;
  const added = await repo.assistant.addConversation(7);
  conversation = added.id;
  auth = await cookieFor(7);
});

afterEach(() => restore());

const send = async (id: string | number, body: string, headers = {}) =>
  POST(
    new Request(`https://app.test/api/conversations/${id}/messages`, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json', ...auth, ...headers },
    }),
    { params: Promise.resolve({ id: String(id) }) },
  );

const turns = async () => dataServices(db).assistant.listMessages(conversation);

describe('POST /api/conversations/:id/messages', () => {
  it('answers 201 with the answer citing the story it drew on', async () => {
    const res = await send(conversation, '{"content":"Is rust safe?"}');
    expect(res.status).toBe(201);
    expect(await res.json()).toMatchObject({
      role: 'assistant',
      content: `Rust is safe [#${story}].`,
      citations: [
        { article_id: String(story), title: 'Rust', href: `/article/${story}` },
      ],
    });
  });

  it('answers with the conversation’s Location', async () => {
    const res = await send(conversation, '{"content":"Is rust safe?"}');
    expect(res.headers.get('location')).toMatch(
      new RegExp(`/api/conversations/${conversation}$`, 'u'),
    );
  });

  it('keeps the question and the answer', async () => {
    await send(conversation, '{"content":"Is rust safe?"}');
    const kept = await turns();
    expect(kept.map((t) => t.role)).toEqual(['user', 'assistant']);
  });

  it('gives the model the retrieved story', async () => {
    await send(conversation, '{"content":"Is rust safe?"}');
    expect(JSON.stringify(run.mock.calls[0])).toContain('Rust is memory safe.');
  });

  it('titles the conversation by its first question', async () => {
    await send(conversation, '{"content":"Is rust safe?"}');
    const saved = await dataServices(db).assistant.getConversation(
      7,
      conversation,
    );
    expect(saved?.title).toBe('Is rust safe?');
  });

  it('runs the tools the model calls and cites what they found', async () => {
    run
      .mockResolvedValueOnce({
        tool_calls: [{ name: 'get_story', arguments: { id: story } }],
      })
      .mockResolvedValueOnce({ response: `Read it [#${story}] [#999].` });
    const res = await send(conversation, '{"content":"What is new?"}');
    expect(JSON.stringify(run.mock.calls[1])).toContain('Rust is memory safe.');
    expect(await res.json()).toMatchObject({
      citations: [{ article_id: String(story) }],
    });
  });

  it('answers 429 once today’s budget is used up, asking nothing', async () => {
    for (let index = 0; index < DAILY_LIMITS.assistant; index++) {
      await dataServices(db).assistant.recordUsage(7, 'assistant');
    }
    const res = await send(conversation, '{"content":"Q"}');
    expect(res.status).toBe(429);
    expect(run).not.toHaveBeenCalled();
  });

  it('answers 400 as a problem for a blank question', async () => {
    const res = await send(conversation, '{"content":""}');
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toBe('application/problem+json');
  });

  it('answers 415 for a body that is not JSON', async () => {
    const res = await send(conversation, 'x', { 'Content-Type': 'text/plain' });
    expect(res.status).toBe(415);
  });

  it.each(['999', 'abc'])('answers 404 for conversation %j', async (id) => {
    const res = await send(id, '{"content":"Q"}');
    expect(res.status).toBe(404);
  });

  it('answers 404 to another person', async () => {
    auth = await cookieFor(8);
    const res = await send(conversation, '{"content":"Q"}');
    expect(res.status).toBe(404);
  });

  it('answers 502, keeping nothing, when the model fails', async () => {
    run.mockRejectedValue(new Error('down'));
    const res = await send(conversation, '{"content":"Q"}');
    expect(res.status).toBe(502);
    expect(await turns()).toEqual([]);
  });

  it('answers 403 for a request from another site', async () => {
    const res = await send(conversation, '{"content":"Q"}', {
      'Sec-Fetch-Site': 'cross-site',
    });
    expect(res.status).toBe(403);
  });

  it('answers 401 when nobody is signed in', async () => {
    auth = {};
    const res = await send(conversation, '{"content":"Q"}');
    expect(res.status).toBe(401);
  });
});
