/**
 * @packageDocumentation
 *
 * The daily AI budgets: the UTC day a count runs over, and the count of
 * questions a person has asked of each kind on that day. The counts are kept
 * through the repository the service is given.
 */

import type { UsageRepository } from '@/domain/modules/usage/repository';
import type { UsageDay, UsageKind } from '@/domain/modules/usage/model';

/**
 * Counts the questions asked of the model against each person's daily budget.
 * A caller asks {@link UsageService.day} for the window, then
 * {@link UsageService.usageSince} for how much of it is spent.
 */
export class UsageService {
  /** @param store - the repository that keeps the usage rows */
  constructor(readonly store: UsageRepository) {}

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

  /** Note one question asked of the model; a cached answer is noted but not counted. */
  async recordUsage(
    ...args: Parameters<UsageRepository['recordUsage']>
  ): ReturnType<UsageRepository['recordUsage']> {
    return this.store.recordUsage(...args);
  }

  /** How many questions of `kind` the person asked of the model since `since`. */
  async usageSince(
    userId: number,
    kind: UsageKind,
    since: string,
  ): Promise<number> {
    return this.store.usageSince(userId, kind, since);
  }
}
