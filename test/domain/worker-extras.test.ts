import { afterEach, describe, expect, it, jest } from '@jest/globals';
import {
  BriefingRun,
  FeedImportRun,
  calls,
  faults,
  resetDouble,
  run,
  scheduled,
  setPurgeFails,
  step,
  tick,
} from '../helpers/worker-extras';
import { fixtureContext, fixtureEnv } from './fixtures';
import type { DueBriefing } from '@/domain/workflows/list-due-briefings';

afterEach(() => {
  resetDouble();
  jest.restoreAllMocks();
});

describe('DailyScrape', () => {
  it('fetches each source, clusters the edition, backfills, then lays out each issue', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await run()).toEqual({ sources: 2, ok: 2, articles: 10 });
    expect(calls).toEqual([
      'step:list sources',
      'step:fetch source 1',
      'scrape:1:2026-11-01',
      'step:fetch source 2',
      'scrape:2:2026-11-01',
      'step:cluster edition',
      'cluster:2026-11-01',
      'step:list notified readers',
      'step:notify new stories for user 7',
      'notice:7:2026-11-01',
      'step:notify new stories for user 9',
      'notice:9:2026-11-01',
      'step:backfill recent editions',
      'backfillRecent:7',
      'step:list readers',
      'step:lay out issue for user 7',
      'issue:7:2026-11-01',
      'step:notify user 7',
      'push:7:2026-11-01',
      'step:lay out issue for user 8',
      'issue:8:2026-11-01',
      'step:notify user 8',
      'push:8:2026-11-01',
      'step:list custom editions',
      'step:lay out issue for edition 30',
      'edition:30:2026-11-01',
    ]);
  });

  it('records a source that still fails and moves on', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    faults.failing.add(1);
    expect(await run()).toEqual({ sources: 2, ok: 1, articles: 5 });
    expect(calls).toContain('step:record failure of source 1');
    expect(calls).toContain('recordFetch:1:feed down');
    expect(calls).toContain('scrape:2:2026-11-01');
  });

  it('counts a source whose answer was refused without retrying or recording it again', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    faults.refusing.add(1);
    expect(await run()).toEqual({ sources: 2, ok: 1, articles: 5 });
    expect(calls).not.toContain('step:record failure of source 1');
  });
});

describe('DailyScrape issues', () => {
  it('logs an issue that still fails and lays out the next reader', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    faults.failingIssues.add(7);
    await run();
    expect(String(error.mock.calls[0]?.[0])).toContain('issue.failed');
    expect(calls).toContain('issue:8:2026-11-01');
  });
});

describe('DailyScrape notifications', () => {
  it('does not notify a reader whose issue failed', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    faults.failingIssues.add(7);
    await run();
    expect(calls).not.toContain('push:7:2026-11-01');
    expect(calls).toContain('push:8:2026-11-01');
  });

  it('logs new-story notifications that fail and goes on', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    faults.failingNotices.add(7);
    await run();
    expect(String(error.mock.calls[0]?.[0])).toContain('notification.failed');
    expect(calls).toContain('issue:7:2026-11-01');
  });

  it('logs a notification that fails and notifies the next reader', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    faults.failingPushes.add(7);
    await run();
    expect(String(error.mock.calls[0]?.[0])).toContain('push.failed');
    expect(calls).toContain('push:8:2026-11-01');
  });
});

describe('DailyScrape custom editions', () => {
  it('logs an edition issue that still fails', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    faults.failingIssues.add(30);
    await run();
    expect(String(error.mock.calls[0]?.[0])).toContain('"edition":30');
  });
});

describe('DailyScrape fetch-only runs', () => {
  it('fetches the due sources and stops there', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await run({ fetchOnly: true })).toEqual({
      sources: 2,
      ok: 2,
      articles: 10,
    });
    expect(calls.filter((c) => c.startsWith('step:'))).toEqual([
      'step:list sources',
      'step:fetch source 1',
      'step:fetch source 2',
    ]);
  });
});

describe('scheduled', () => {
  const fire = async (
    create: (options: unknown) => Promise<{ id: string }>,
    time = '2026-11-01T06:00:00Z',
  ) =>
    scheduled(
      tick(time),
      fixtureEnv({ DAILY_SCRAPE: { create } }),
      fixtureContext(),
    );

  it('starts the whole daily run at 06:00 UTC', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const create = jest.fn<(options: unknown) => Promise<{ id: string }>>(
      async () => ({ id: 'run-1' }),
    );
    await fire(create);
    expect(create).toHaveBeenCalledWith({ params: { fetchOnly: false } });
  });

  it('starts a fetch of the due sources the rest of the day', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const create = jest.fn<(options: unknown) => Promise<{ id: string }>>(
      async () => ({ id: 'run-2' }),
    );
    await fire(create, '2026-11-01T13:35:00Z');
    expect(create).toHaveBeenCalledWith({ params: { fetchOnly: true } });
  });

  it('logs a run that could not start instead of letting it escape', async () => {
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await fire(async () => {
      throw new Error('no binding');
    });
    const logged = String(error.mock.calls[0]?.[0]);
    expect(logged).toContain('scrape.failed');
    expect(logged).toContain('no binding');
  });
});

describe('scheduled clean-up', () => {
  const fire = async () =>
    scheduled(
      tick('2026-11-08T13:35:00Z'),
      fixtureEnv({ DAILY_SCRAPE: { create: async () => ({ id: 'run' }) } }),
      fixtureContext(),
    );

  it('deletes expired OAuth codes and tokens and week-old imports', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    await fire();
    expect(calls).toContain(
      `purgeAuth:${Date.parse('2026-11-08T13:35:00Z') / 1000}`,
    );
    expect(calls).toContain('purgeImports:2026-11-01T13:35:00.000Z');
  });

  it('logs a clean-up that failed instead of letting it escape', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    setPurgeFails(true);
    await fire();
    expect(error.mock.calls.map(String).join(',')).toContain('purge.failed');
  });
});

describe('FeedImportRun', () => {
  const feeds = (n: number) =>
    Array.from({ length: n }, (_v, index) => ({
      url: `https://f.test/${index}`,
    }));
  const importRun = async (n: number) =>
    FeedImportRun.prototype.run.call(
      { env: { DB: {} } },
      {
        payload: { id: 'imp', user: 7, feeds: feeds(n) },
        timestamp: new Date('2026-11-01T06:00:00Z'),
        instanceId: 'imp',
        workflowName: 'feed-import',
      },
      step,
    );

  it('follows the entries a chunk per step, marks it complete, then fetches the new feeds', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(await importRun(3)).toEqual({ added: 3 });
    expect(calls).toEqual([
      'step:import feeds from 0',
      'chunk:imp:7:2',
      'step:import feeds from 2',
      'chunk:imp:7:1',
      'step:mark complete',
      'finish:imp:complete',
      'step:fetch source 100',
      'refresh:100',
      'step:fetch source 101',
      'refresh:101',
      'step:fetch source 100',
      'refresh:100',
    ]);
  });

  it('marks the import failed when a chunk still fails', async () => {
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    faults.failingChunks.add(1);
    expect(await importRun(3)).toEqual({ added: 2 });
    expect(calls).toContain('finish:imp:failed');
    expect(calls).not.toContain('step:fetch source 100');
    expect(String(error.mock.calls[0]?.[0])).toContain('import.failed');
  });

  it('logs a first fetch that fails and fetches the next', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    faults.failing.add(100);
    await importRun(2);
    expect(String(error.mock.calls[0]?.[0])).toContain('fetch.failed');
    expect(calls).toContain('refresh:101');
  });
});

describe('BriefingRun', () => {
  const brief = async (due: DueBriefing[]) =>
    BriefingRun.prototype.run.call(
      { env: { DB: {} } },
      {
        payload: { due, at: '2026-11-01T08:30:00Z' },
        timestamp: new Date('2026-11-01T08:30:00Z'),
        instanceId: 'brief',
        workflowName: 'briefings',
      },
      step,
    );

  it('writes each due briefing as its own step and pushes a notice', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(
      await brief([{ user: 7, slot: 'morning', date: '2026-11-01' }]),
    ).toEqual({ due: 1, written: 1 });
    expect(calls).toEqual([
      'step:brief user 7 morning 2026-11-01',
      'brief:7:morning:2026-11-01',
      'step:notify user 7 of briefing 40',
      'briefing-push:7:40',
    ]);
  });

  it('skips a briefing another run wrote meanwhile', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    faults.written.add('7:morning:2026-11-01');
    expect(
      await brief([{ user: 7, slot: 'morning', date: '2026-11-01' }]),
    ).toEqual({ due: 1, written: 0 });
    expect(calls).not.toContain('brief:7:morning:2026-11-01');
  });

  it('pushes nothing when too few stories made a briefing', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    faults.thinBriefings.add(7);
    await brief([{ user: 7, slot: 'morning', date: '2026-11-01' }]);
    expect(calls.some((c) => c.startsWith('briefing-push'))).toBe(false);
  });

  it('logs a briefing that still fails and writes the next', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    faults.failingBriefings.add(7);
    expect(
      await brief([
        { user: 7, slot: 'morning', date: '2026-11-01' },
        { user: 9, slot: 'morning', date: '2026-11-01' },
      ]),
    ).toEqual({ due: 2, written: 1 });
    expect(String(error.mock.calls[0]?.[0])).toContain('briefing.failed');
  });
});

describe('scheduled briefings', () => {
  const scrape = jest.fn<(opts: unknown) => Promise<{ id: string }>>(
    async () => ({ id: 'scrape' }),
  );
  const fire = async (create: (opts: unknown) => Promise<{ id: string }>) =>
    scheduled(
      tick('2026-11-01T08:30:00Z'),
      fixtureEnv({
        DB: {},
        DAILY_SCRAPE: { create: scrape },
        BRIEFINGS: { create },
      }),
      fixtureContext(),
    );

  it('starts a briefing run with what came due, after the scrape', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const create = jest.fn<(opts: unknown) => Promise<{ id: string }>>(
      async () => ({ id: 'run-2' }),
    );
    await fire(create);
    expect(scrape).toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith({
      params: {
        due: [
          { user: 7, slot: 'morning', date: '2026-11-01' },
          { user: 7, slot: 'evening', date: '2026-11-01' },
        ],
        at: '2026-11-01T08:30:00.000Z',
      },
    });
  });

  it('starts nothing when nothing is due', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    faults.written.add('7:morning:2026-11-01');
    faults.written.add('7:evening:2026-11-01');
    const create = jest.fn<(opts: unknown) => Promise<{ id: string }>>(
      async () => ({ id: 'run-2' }),
    );
    await fire(create);
    expect(create.mock.calls).toEqual([]);
  });

  it('logs a briefing run that could not start', async () => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    await fire(async () => {
      throw new Error('no binding');
    });
    expect(
      error.mock.calls.some((c) => String(c[0]).includes('briefings.failed')),
    ).toBe(true);
  });

  it('still checks briefings when the scrape could not start', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    scrape.mockRejectedValueOnce(new Error('down'));
    const create = jest.fn<(opts: unknown) => Promise<{ id: string }>>(
      async () => ({ id: 'run-2' }),
    );
    await fire(create);
    expect(create).toHaveBeenCalledWith({
      params: expect.objectContaining({ due: expect.any(Array) }),
    });
  });
});
