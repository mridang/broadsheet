import { afterEach, beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { DAILY_LIMITS } from '@/domain/modules/usage';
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
import type { Data } from '@/domain/services';

const { GET } = await import('@/app/api/users/self/usage/route');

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

const usage = async () =>
  GET(new Request('https://app.test/api/users/self/usage', { headers: auth }));

describe('GET /api/users/self/usage', () => {
  it('answers 200 with today’s budgets', async () => {
    await repo.assistant.recordUsage(7, 'answer');
    const res = await usage();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      answers: { used: 1, limit: DAILY_LIMITS.answer },
      assistant: { used: 0, limit: DAILY_LIMITS.assistant },
      transcriptions: { used: 0, limit: DAILY_LIMITS.transcription },
    });
  });

  it('includes the AI classifier budget', async () => {
    await repo.assistant.recordUsage(7, 'classifier');
    const res = await usage();
    expect(await res.json()).toMatchObject({
      classifiers: { used: 1, limit: DAILY_LIMITS.classifier },
    });
  });

  it('counts only the caller’s questions', async () => {
    await repo.assistant.recordUsage(8, 'answer');
    const res = await usage();
    expect(await res.json()).toMatchObject({
      answers: { used: 0 },
    });
  });

  it('answers 401 when nobody is signed in', async () => {
    auth = {};
    const res = await usage();
    expect(res.status).toBe(401);
  });
});
