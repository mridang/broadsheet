/**
 * @packageDocumentation
 *
 * Places a moment in the UTC day that a daily budget is counted in, and says
 * how long a person must wait for the next one. It holds no state, so the
 * caller builds it with `new UsageService()`.
 */

import type { UsageDay } from '@/domain/modules/usage/model';

/** Works out the UTC day a daily budget is counted in. */
export class UsageService {
  /**
   * The UTC day `now` falls in, and the seconds until the next one begins.
   *
   * @param now - the moment to place
   * @returns the day's start as stored timestamps write it, and the wait
   */
  day(now: Date): UsageDay {
    const start = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const next = start.getTime() + 86_400_000;
    return {
      since: `${start.toISOString().slice(0, 10)} 00:00:00`,
      retryAfter: Math.max(1, Math.ceil((next - now.getTime()) / 1000)),
    };
  }
}
