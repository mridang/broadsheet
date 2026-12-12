import { beforeEach, describe, expect, it } from '@jest/globals';

import { z } from 'zod';
import { createDatabase } from '@/domain/db/client';
import { dataServices } from '@/domain/services';
import { fixtureAi } from '../fixtures';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import { following, notifyWorkflows } from '../../helpers/notify';
import type { Database } from '@/domain/db/client';

let db: Database;

beforeEach(() => {
  db = createDatabase(sqliteD1(...APP_MIGRATIONS).d1);
});

/** A prompt rule on `user`, and the stories of today they have not been told about. */
async function promptRule(userId: number, titles: readonly string[]) {
  const repo = dataServices(db);
  await repo.notifications.addRule(userId, {
    kind: 'prompt',
    value: 'news about Rust',
    is_regex: false,
    scope: 'all',
    channels: ['webhook'],
  });
  const [rule] = await repo.notifications.rules(userId);
  const followed = await repo.notifications.undeliveredFollowedStories(
    userId,
    '2026-10-02',
  );
  return {
    rule: rule!,
    followed: followed.filter((s) => titles.includes(s.title ?? '')),
  };
}

describe('PromptMatches', () => {
  it('keeps the stories Workers AI says match, asking each once', async () => {
    const { user } = await following(db, ['Rust 1', 'Go', 'Rust 2']);
    const { rule, followed } = await promptRule(user.id, [
      'Rust 1',
      'Go',
      'Rust 2',
    ]);
    const questions: string[] = [];
    const AI = fixtureAi(async (_model, input) => {
      const content = z
        .looseObject({
          messages: z.array(z.looseObject({ content: z.string() })),
        })
        .parse(input).messages[1]!.content;
      questions.push(content);
      return { response: content.includes('Story: Rust') ? 'Yes' : 'No' };
    });
    const matched = await notifyWorkflows(db, { AI }).promptMatches.run(
      { AI },
      user.id,
      rule,
      followed,
    );
    expect(matched.map((s) => s.title)).toEqual(
      expect.arrayContaining(['Rust 1', 'Rust 2']),
    );
    expect(matched).toHaveLength(2);
    expect(questions).toHaveLength(3);
  });

  it('matches nothing when Workers AI is missing', async () => {
    const { user } = await following(db, ['Rust 1']);
    const { rule, followed } = await promptRule(user.id, ['Rust 1']);
    expect(
      await notifyWorkflows(db).promptMatches.run({}, user.id, rule, followed),
    ).toEqual([]);
  });
});
