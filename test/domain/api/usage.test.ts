import { beforeEach, describe, expect, it } from '@jest/globals';

import { budget, overBudget } from '@/domain/api/usage';
import { DAILY_LIMITS } from '@/domain/modules/usage';
import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { Data } from '@/domain/services';

let repo: Data;
const now = new Date('2099-01-01T23:00:00Z');

beforeEach(() => {
  repo = dataServices(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));
});

/** Note `n` questions of `kind` for person 1, stamped today in `now`'s day. */
async function asked(n: number, kind: 'answer' | 'assistant' = 'answer') {
  for (let index = 0; index < n; index++) {
    await repo.assistant.recordUsage(1, kind);
  }
}

describe('budget', () => {
  it('reports what is used and left, and when it resets', async () => {
    await asked(2);
    expect(await budget(repo, 1, 'answer', new Date())).toMatchObject({
      used: 2,
      limit: DAILY_LIMITS.answer,
      remaining: DAILY_LIMITS.answer - 2,
    });
    const resetting = await budget(repo, 1, 'answer', now);
    expect(resetting.resets_at).toBe('2099-01-02T00:00:00Z');
  });

  it('counts each kind on its own', async () => {
    await asked(3, 'assistant');
    const answer = await budget(repo, 1, 'answer', new Date());
    expect(answer.used).toBe(0);
  });
});

describe('overBudget', () => {
  it('lets a person with questions left ask', async () => {
    expect(await overBudget(repo, 1, 'answer', new Date())).toBeUndefined();
  });

  it('answers 429 with Retry-After to the next UTC day when the budget is used up', async () => {
    await asked(DAILY_LIMITS.assistant, 'assistant');
    const at = new Date();
    const res = await overBudget(repo, 1, 'assistant', at);
    expect(res?.status).toBe(429);
    expect(res?.headers.get('content-type')).toBe('application/problem+json');
    expect(Number(res?.headers.get('retry-after'))).toBeGreaterThan(0);
    const body = await res?.json<{ detail: string }>();
    expect(body?.detail).toContain(
      `all ${DAILY_LIMITS.assistant} assistant questions`,
    );
  });
});
