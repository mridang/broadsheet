/**
 * @packageDocumentation
 *
 * The daily budgets for asking the model, the UTC day they are counted in, and
 * the usage rows (`aiUsage`) that record each question the model is asked. The
 * usage module owns that table and no other.
 *
 * @example
 * ```ts
 * const usage = new UsageService();
 * const { since, retryAfter } = usage.day(new Date());
 * const left = DAILY_LIMITS.answer;
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { DAILY_LIMITS } from '@/domain/modules/usage/model';
export type { UsageDay } from '@/domain/modules/usage/model';
export type { UsagePorts } from '@/domain/modules/usage/ports';
export { UsageService } from '@/domain/modules/usage/service';
export type { UsageKind } from '@/domain/modules/usage/model';
