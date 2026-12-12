import { describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { RiversRepository, RiversService } from '@/domain/modules/rivers';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

const rivers = new RiversService(
  new RiversRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
);

describe('RiversService.parseRiverId', () => {
  it.each([
    ['all', { kind: 'all' }],
    ['saves', { kind: 'saves' }],
    ['feed:3', { kind: 'feed', id: 3 }],
    ['edition:12', { kind: 'edition', id: 12 }],
  ])('reads %s', (riverId, target) => {
    expect(rivers.parseRiverId(riverId)).toEqual(target);
  });

  it.each(['river:', 'feed:0', 'feed:x', 'section:', 'folder:1'])(
    'refuses %s',
    (riverId) => {
      expect(rivers.parseRiverId(riverId)).toBeUndefined();
    },
  );
});
