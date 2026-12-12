/**
 * @packageDocumentation
 *
 * The daily budgets for asking the model, and the UTC day they are counted in.
 *
 * @example
 * ```ts
 * const usage = new UsageService();
 * const { since, retryAfter } = usage.day(new Date());
 * const left = DAILY_LIMITS.answer;
 * ```
 */

export { DAILY_LIMITS } from '@/domain/modules/usage/model';
export type { UsageDay } from '@/domain/modules/usage/model';
export type { UsagePorts } from '@/domain/modules/usage/ports';
export { UsageService } from '@/domain/modules/usage/service';
export type { UsageKind } from '@/domain/modules/usage/model';
