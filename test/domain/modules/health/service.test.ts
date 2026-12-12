import { describe, expect, it } from '@jest/globals';

import { HealthService } from '@/domain/modules/health';

describe('HealthService', () => {
  it('answers healthy with no extra details when the app checks nothing more', async () => {
    const health = new HealthService();
    expect(await health.check()).toEqual({ ok: true, details: {} });
  });
});
