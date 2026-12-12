import { afterEach, describe, expect, it } from '@jest/globals';

import { LayOutIssues } from '@/domain/workflows/lay-out-issues';
import { captureLogs } from '../../helpers/logs';
import { stepRunner, standIn } from '../../helpers/workflow-double';
import type { EditionsService } from '@/domain/modules/editions';
import type { PublishEditionIssue } from '@/domain/workflows/publish-edition-issue';
import type { PublishIssue } from '@/domain/workflows/publish-issue';
import type { SendIssueReady } from '@/domain/workflows/send-issue-ready';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';

const logs = captureLogs();
const calls: string[] = [];
/** Readers whose issue fails, and custom editions whose issue fails. */
const failingIssues = new Set<number>();
const failingPushes = new Set<number>();

const laying = () =>
  new LayOutIssues(
    standIn<SubscriptionsService>({ readerIds: async () => [7, 8] }),
    standIn<EditionsService>({
      allCustomEditions: async () => [{ id: 30, user_id: 7 }],
    }),
    standIn<PublishIssue>({
      run: async (user: number, date: string) => {
        calls.push(`issue:${user}:${date}`);
        if (failingIssues.has(user)) {
          throw new Error('model down');
        }
        return 3;
      },
    }),
    standIn<SendIssueReady>({
      run: async (_env: unknown, user: number, date: string) => {
        calls.push(`push:${user}:${date}`);
        if (failingPushes.has(user)) {
          throw new Error('database down');
        }
        return { sent: 1, failed: 0, removed: 0 };
      },
    }),
    standIn<PublishEditionIssue>({
      run: async (edition: { id: number }, date: string) => {
        calls.push(`edition:${edition.id}:${date}`);
        if (failingIssues.has(edition.id)) {
          throw new Error('model down');
        }
        return 2;
      },
    }),
  );

afterEach(() => {
  calls.length = 0;
  failingIssues.clear();
  failingPushes.clear();
});

describe('LayOutIssues', () => {
  it('lays out and announces each reader issue, then each custom edition, and counts them', async () => {
    const steps: string[] = [];
    expect(
      await laying().run(
        stepRunner(steps),
        standIn<CloudflareEnv>({}),
        '2026-11-01',
      ),
    ).toBe(3);
    expect(steps).toEqual([
      'step:list readers',
      'step:lay out issue for user 7',
      'step:notify user 7',
      'step:lay out issue for user 8',
      'step:notify user 8',
      'step:list custom editions',
      'step:lay out issue for edition 30',
    ]);
    expect(calls).toEqual([
      'issue:7:2026-11-01',
      'push:7:2026-11-01',
      'issue:8:2026-11-01',
      'push:8:2026-11-01',
      'edition:30:2026-11-01',
    ]);
  });

  it('does not announce a reader whose issue failed, and logs it', async () => {
    failingIssues.add(7);
    expect(
      await laying().run(
        stepRunner([]),
        standIn<CloudflareEnv>({}),
        '2026-11-01',
      ),
    ).toBe(2);
    expect(calls).not.toContain('push:7:2026-11-01');
    expect(calls).toContain('issue:8:2026-11-01');
    expect(JSON.stringify(logs.lines)).toContain('issue.failed');
  });

  it('logs a push that fails and still counts the issue', async () => {
    failingPushes.add(7);
    expect(
      await laying().run(
        stepRunner([]),
        standIn<CloudflareEnv>({}),
        '2026-11-01',
      ),
    ).toBe(3);
    expect(JSON.stringify(logs.lines)).toContain('push.failed');
  });

  it('logs a custom edition whose issue still fails', async () => {
    failingIssues.add(30);
    await laying().run(
      stepRunner([]),
      standIn<CloudflareEnv>({}),
      '2026-11-01',
    );
    expect(JSON.stringify(logs.lines)).toContain(String.raw`\"edition\":30`);
  });
});
