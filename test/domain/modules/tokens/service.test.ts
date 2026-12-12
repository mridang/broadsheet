import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { TokensRepository, TokensService } from '@/domain/modules/tokens';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let tokens: TokensService;

beforeEach(() => {
  tokens = new TokensService(
    new TokensRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
  );
});

describe('TokensService', () => {
  it('finds a token by its hash and revokes only the person’s own', async () => {
    const token = await tokens.add(1, 'h1', { scope: 'saves', tag: 'x' });
    expect(await tokens.byHash('h1')).toMatchObject({
      id: token.id,
      scope: 'saves',
      tag: 'x',
      section_id: null,
    });
    expect(await tokens.byHash('h2')).toBeUndefined();
    expect(await tokens.remove(2, token.id)).toBe(false);
    expect(await tokens.remove(1, token.id)).toBe(true);
    expect(await tokens.list(1)).toEqual([]);
  });

  it('keeps the filter, and reads every token as all by default', async () => {
    const focused = await tokens.add(1, 'h1', {
      scope: 'edition',
      filter: 'focus',
    });
    expect(focused.filter).toBe('focus');
    const everything = await tokens.add(1, 'h2', { scope: 'edition' });
    expect(everything.filter).toBe('all');
  });

  it('lists a person’s tokens newest first', async () => {
    const first = await tokens.add(1, 'a', { scope: 'saves' });
    const second = await tokens.add(1, 'b', { scope: 'highlights' });
    const listed = await tokens.list(1);
    expect(listed.map((t) => t.id)).toEqual([second.id, first.id]);
  });

  it.each([
    ['all', -2, true],
    ['all', -1, true],
    ['unread', -2, false],
    ['unread', -1, false],
    ['unread', 0, true],
    ['focus', 0, false],
    ['focus', 1, true],
  ] as const)('a %s feed keeps a story scored %d: %s', (filter, score, yes) => {
    expect(tokens.keeps(filter, score)).toBe(yes);
  });
});
