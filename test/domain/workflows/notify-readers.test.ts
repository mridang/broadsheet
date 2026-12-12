import { afterEach, describe, expect, it } from '@jest/globals';

import { NotifyReaders } from '@/domain/workflows/notify-readers';
import { captureLogs } from '../../helpers/logs';
import { stepRunner, standIn } from '../../helpers/workflow-double';
import type { NotificationsService } from '@/domain/modules/notifications';
import type { NotifyNewStories } from '@/domain/workflows/notify-new-stories';

const logs = captureLogs();
const calls: string[] = [];
const failing = new Set<number>();

const notifying = () =>
  new NotifyReaders(
    standIn<NotificationsService>({
      notifiedUserIds: async () => [7],
      ruleUserIds: async () => [7, 9],
    }),
    standIn<NotifyNewStories>({
      run: async (_env: unknown, user: number, date: string) => {
        calls.push(`notice:${user}:${date}`);
        if (failing.has(user)) {
          throw new Error('database down');
        }
        return { stories: 1, pushed: 1, emailed: 0, hooked: 0 };
      },
    }),
  );

afterEach(() => {
  calls.length = 0;
  failing.clear();
});

describe('NotifyReaders', () => {
  it('notifies each reader with a feed or a rule once, in id order', async () => {
    const steps: string[] = [];
    await notifying().run(
      stepRunner(steps),
      standIn<CloudflareEnv>({}),
      '2026-11-01',
    );
    expect(steps).toEqual([
      'step:list notified readers',
      'step:notify new stories for user 7',
      'step:notify new stories for user 9',
    ]);
    expect(calls).toEqual(['notice:7:2026-11-01', 'notice:9:2026-11-01']);
  });

  it('logs a reader whose notifications fail and notifies the next', async () => {
    failing.add(7);
    await notifying().run(
      stepRunner([]),
      standIn<CloudflareEnv>({}),
      '2026-11-01',
    );
    expect(JSON.stringify(logs.lines)).toContain('notification.failed');
    expect(calls).toContain('notice:9:2026-11-01');
  });
});
