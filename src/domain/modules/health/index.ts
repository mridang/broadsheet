/**
 * @packageDocumentation
 *
 * What this app checks about itself for `GET /health`, beyond whether the
 * Worker is up and the database is bound (`src/app/health/route.ts`, which is
 * the same in every app). An app with nothing more to check answers that all
 * is well. The shell that protects the app's responses asks the same check, so
 * a check that fails is seen by both the health route and the shell.
 *
 * @example
 * ```ts
 * const health = new HealthService();
 * const { ok, details } = await health.check();
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export type { AppHealth } from '@/domain/modules/health/model';
export type { HealthPorts } from '@/domain/modules/health/ports';
export { HealthService } from '@/domain/modules/health/service';
