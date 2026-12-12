import { afterEach, describe, expect, it } from '@jest/globals';

import { WriteDueBriefings } from '@/domain/workflows/write-due-briefings';
import { captureLogs } from '../../helpers/logs';
import { stepRunner, standIn } from '../../helpers/workflow-double';
import type { DueBriefing } from '@/domain/workflows/list-due-briefings';
import type { EditionsService } from '@/domain/modules/editions';
import type { SendBriefingReady } from '@/domain/workflows/send-briefing-ready';
import type { WriteScheduledBriefing } from '@/domain/workflows/write-scheduled-briefing';

const logs = captureLogs();
const AT = new Date('2026-11-01T08:30:00Z');
const MORNING = (user: number): DueBriefing => ({
  user,
  slot: 'morning',
  date: '2026-11-01',
});

/** Briefings already written, as `user:slot:date`. */
const written = new Set<string>();
/** Readers whose briefing fails, or comes out too thin to keep. */
const failing = new Set<number>();
const thin = new Set<number>();
const calls: string[] = [];

/** The workflow, over writers that answer from the sets above. */
const writing = () =>
  new WriteDueBriefings(
    standIn<EditionsService>({
      findBriefing: async (user: number, slot: string, date: string) =>
        written.has(`${user}:${slot}:${date}`) ? { id: 1 } : undefined,
    }),
    standIn<WriteScheduledBriefing>({
      run: async (user: number) => {
        calls.push(`brief:${user}`);
        if (failing.has(user)) {
          throw new Error('model down');
        }
        if (thin.has(user)) {
          return { replaced: false };
        }
        return {
          briefing: { id: 40, title: 'Morning', status: 'complete' },
          replaced: false,
        };
      },
    }),
    standIn<SendBriefingReady>({
      run: async (_env: unknown, user: number, id: number) => {
        calls.push(`push:${user}:${id}`);
        return { sent: 1, failed: 0, removed: 0 };
      },
    }),
  );

afterEach(() => {
  written.clear();
  failing.clear();
  thin.clear();
  calls.length = 0;
});

describe('WriteDueBriefings', () => {
  it('writes each due briefing as its own step and pushes a notice', async () => {
    const steps: string[] = [];
    expect(
      await writing().run(
        stepRunner(steps),
        standIn<CloudflareEnv>({}),
        [MORNING(7)],
        AT,
      ),
    ).toEqual({ due: 1, written: 1 });
    expect(steps).toEqual([
      'step:brief user 7 morning 2026-11-01',
      'step:notify user 7 of briefing 40',
    ]);
    expect(calls).toEqual(['brief:7', 'push:7:40']);
  });

  it('skips a briefing another run wrote meanwhile', async () => {
    written.add('7:morning:2026-11-01');
    expect(
      await writing().run(
        stepRunner([]),
        standIn<CloudflareEnv>({}),
        [MORNING(7)],
        AT,
      ),
    ).toEqual({ due: 1, written: 0 });
    expect(calls).toEqual([]);
  });

  it('pushes nothing when too few stories made a briefing', async () => {
    thin.add(7);
    await writing().run(
      stepRunner([]),
      standIn<CloudflareEnv>({}),
      [MORNING(7)],
      AT,
    );
    expect(calls.some((c) => c.startsWith('push'))).toBe(false);
  });

  it('logs a briefing that still fails and writes the next', async () => {
    failing.add(7);
    expect(
      await writing().run(
        stepRunner([]),
        standIn<CloudflareEnv>({}),
        [MORNING(7), MORNING(9)],
        AT,
      ),
    ).toEqual({ due: 2, written: 1 });
    expect(JSON.stringify(logs.lines)).toContain('briefing.failed');
  });
});
