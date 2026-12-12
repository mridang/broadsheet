import { describe, expect, it } from '@jest/globals';

import { CadenceService } from '@/domain/modules/cadence';
import { PurgeExpired } from '@/domain/workflows/purge-expired';
import { captureLogs } from '../../helpers/logs';

const logs = captureLogs();
const AT = new Date('2026-11-08T13:35:00Z');

describe('PurgeExpired', () => {
  it('deletes sign-in data past its expiry and imports finished over a week ago', async () => {
    const purged: unknown[] = [];
    await new PurgeExpired(
      new CadenceService(),
      {
        purge: async (now) => {
          purged.push(['auth', now]);
        },
      },
      {
        purgeFinished: async (before) => {
          purged.push(['imports', before.toISOString()]);
          return 1;
        },
      },
    ).run(AT);
    expect(purged).toEqual([
      ['auth', Date.parse('2026-11-08T13:35:00Z') / 1000],
      ['imports', '2026-11-01T13:35:00.000Z'],
    ]);
    expect(JSON.stringify(logs.lines)).toContain('purge.completed');
  });

  it('logs a clean-up that failed instead of throwing it', async () => {
    await new PurgeExpired(
      new CadenceService(),
      {
        purge: async () => {
          throw new Error('database down');
        },
      },
      { purgeFinished: async () => 0 },
    ).run(AT);
    const logged = JSON.stringify(logs.lines);
    expect(logged).toContain('purge.failed');
    expect(logged).toContain('database down');
  });
});
