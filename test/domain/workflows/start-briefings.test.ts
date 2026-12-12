import { describe, expect, it } from '@jest/globals';

import { StartBriefings } from '@/domain/workflows/start-briefings';
import { captureLogs } from '../../helpers/logs';
import { standIn } from '../../helpers/workflow-double';
import type {
  DueBriefing,
  ListDueBriefings,
} from '@/domain/workflows/list-due-briefings';

const logs = captureLogs();

const MORNING: DueBriefing = { user: 7, slot: 'morning', date: '2026-11-01' };
const AT = new Date('2026-11-01T08:30:00Z');

/** A run starter over a list that answers with `due`. */
const starting = (due: readonly DueBriefing[]) =>
  new StartBriefings(standIn<ListDueBriefings>({ run: async () => due }));

/** The bindings, with the briefing Workflow's `create` as given. */
const bindings = (create: (options: unknown) => Promise<{ id: string }>) =>
  standIn<Pick<CloudflareEnv, 'BRIEFINGS'>>({
    BRIEFINGS: { create },
  });

describe('StartBriefings', () => {
  it('starts one briefing run with what came due and the moment', async () => {
    const started: unknown[] = [];
    await starting([MORNING]).run(
      bindings(async (options) => {
        started.push(options);
        return { id: 'run-2' };
      }),
      AT,
    );
    expect(started).toEqual([
      { params: { due: [MORNING], at: '2026-11-01T08:30:00.000Z' } },
    ]);
    expect(JSON.stringify(logs.lines)).toContain('briefings.started');
  });

  it('starts nothing when nothing is due', async () => {
    const started: unknown[] = [];
    await starting([]).run(
      bindings(async (options) => {
        started.push(options);
        return { id: 'run' };
      }),
      AT,
    );
    expect(started).toEqual([]);
  });

  it('logs a run that could not start instead of throwing it', async () => {
    await starting([MORNING]).run(
      bindings(async () => {
        throw new Error('no binding');
      }),
      AT,
    );
    const logged = JSON.stringify(logs.lines);
    expect(logged).toContain('briefings.failed');
    expect(logged).toContain('no binding');
  });
});
