import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { SESSION_COOKIE } from '@/domain/auth/app';
import { APP_MIGRATIONS } from '../../../../helpers/db/migrations';
import {
  installCloudflareContext,
  sqliteD1,
} from '../../../../helpers/db/sqlite-d1';
import {
  SESSION_SECRET,
  tokenFor,
} from '../../../../domain/auth/auth-test-kit';
import type { Data } from '@/domain/services';

const { GET } = await import('@/app/api/conversations/suggestions/route');

let restore: () => void;
let repo: Data;
let auth: Record<string, string>;

async function cookieFor(uid: number): Promise<Record<string, string>> {
  return {
    cookie: `${SESSION_COOKIE}=${await tokenFor({ id: uid })}`,
  };
}

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  restore = installCloudflareContext(made.d1, { SESSION_SECRET });
  made.raw
    .prepare(
      'INSERT INTO users (id, google_sub, email, session_epoch) VALUES (7, ?, ?, 0), (8, ?, ?, 0)',
    )
    .run('g7', 'a@b.com', 'g8', 'b@b.com');
  repo = dataServices(createDatabase(made.d1));
  auth = await cookieFor(7);
});

afterEach(() => restore());

const list = async () =>
  GET(
    new Request('https://app.test/api/conversations/suggestions', {
      headers: auth,
    }),
  );

describe('GET /api/conversations/suggestions', () => {
  it('answers 200 with starter questions from the person’s saves', async () => {
    const { source_id } = (await repo.models.feeds.addFeed(
      7,
      'https://a.test/f',
    ))!;
    await repo.models.reading.writeEdition(source_id, '2026-10-20', [
      {
        url: 'https://x/1',
        title: 'One',
        source: 'x',
        favicon: '',
        summary: '',
        image: '',
        published_at: '',
        points: 0,
      },
    ]);
    const [a] = await repo.articles.sourceArticles(source_id, '2026-10-20');
    await repo.models.reading.saveArticle(7, a!.id, ['rust']);
    const res = await list();
    expect(res.status).toBe(200);
    const { items } = await res.json<{ items: string[] }>();
    expect(items).toContain('Summarise what I saved under "rust"');
  });

  it('answers 401 when nobody is signed in', async () => {
    auth = {};
    const res = await list();
    expect(res.status).toBe(401);
  });
});
