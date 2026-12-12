/**
 * @packageDocumentation
 *
 * When the background runs start and what they keep: the cron that starts the
 * whole daily pipeline or only a fetch, the clean-up of expired sign-in data
 * and of old imports, and the retry policies of the steps the runs are made
 * of. The module reads no table and calls no other module, so it has no
 * repository; the workflows that run the steps are what use it.
 *
 * @example
 * ```ts
 * const cadence = new CadenceService();
 * const fetchOnly = !cadence.isDailyRun(event.scheduledTime);
 * const keptSince = cadence.importRetentionStart(new Date());
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  AI_STEP,
  DAILY_HOUR,
  FETCH_STEP,
  IMPORT_KEPT_MS,
} from '@/domain/modules/cadence/model';
export type { CadencePorts } from '@/domain/modules/cadence/ports';
export { CadenceService } from '@/domain/modules/cadence/service';
