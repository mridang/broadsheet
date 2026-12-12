import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import {
  SubscriptionsRepository,
  SubscriptionsService,
} from '@/domain/modules/subscriptions';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let subscriptions: SubscriptionsService;

beforeEach(() => {
  subscriptions = new SubscriptionsService(
    new SubscriptionsRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1)),
  );
});

describe('comparable', () => {
  it('is empty for nothing or a non-address', () => {
    expect(subscriptions.comparable()).toBe('');
    expect(subscriptions.comparable('nonsense')).toBe('');
  });
  it('ignores scheme, www, fragment and trailing slashes but not the query', () => {
    expect(subscriptions.comparable('HTTPS://www.A.test/x/#f')).toBe(
      'a.test/x',
    );
    expect(subscriptions.comparable('https://a.test/x?y=1')).toBe(
      'a.test/x?y=1',
    );
  });
});

describe('comparable trailing slashes', () => {
  it.each([
    ['https://a.test', 'a.test'],
    ['https://a.test/', 'a.test'],
    ['https://a.test////', 'a.test'],
    ['https://a.test/x///?q=1', 'a.test/x?q=1'],
    ['https://a.test/x//y/', 'a.test/x//y'],
  ])('reads %s as %s', (address, expected) => {
    expect(subscriptions.comparable(address)).toBe(expected);
  });
});
