import { beforeEach, describe, expect, it } from '@jest/globals';

import { createDatabase } from '@/domain/db/client';
import { IssuesRepository } from '@/domain/modules/issues';
import { APP_MIGRATIONS } from '../../../helpers/db/migrations';
import { sqliteD1 } from '../../../helpers/db/sqlite-d1';

let issues: IssuesRepository;

beforeEach(() => {
  issues = new IssuesRepository(createDatabase(sqliteD1(...APP_MIGRATIONS).d1));
});

describe('saveIssue', () => {
  it('stores the paper for a day and replaces it when saved again', async () => {
    await issues.saveIssue(1, '2026-12-13', '{"v":1}', 'morning');
    await issues.saveIssue(1, '2026-12-13', '{"v":2}', 'evening');
    const stored = await issues.getIssue(1, '2026-12-13');
    expect(stored?.layout).toBe('{"v":2}');
    expect(stored?.briefing).toBe('evening');
  });
});

describe('getIssue', () => {
  it('is undefined for a day with no paper', async () => {
    expect(await issues.getIssue(1, '2026-12-13')).toBeUndefined();
  });
});

describe('listIssues', () => {
  it('lists one person newest first and pages with before', async () => {
    await issues.saveIssue(1, '2026-12-11', '{}', null);
    await issues.saveIssue(1, '2026-12-12', '{}', 'a');
    await issues.saveIssue(1, '2026-12-13', '{}', 'b');
    await issues.saveIssue(2, '2026-12-13', '{}', 'other');
    const all = await issues.listIssues(1, 10);
    expect(all.map((index) => index.date)).toEqual([
      '2026-12-13',
      '2026-12-12',
      '2026-12-11',
    ]);
    const before = await issues.listIssues(1, 10, '2026-12-13');
    expect(before.map((index) => index.date)).toEqual([
      '2026-12-12',
      '2026-12-11',
    ]);
  });
});
