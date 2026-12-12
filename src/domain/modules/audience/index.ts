/**
 * @packageDocumentation
 *
 * Who is told about a story and how many, as NewsBlur caps it: a feed's stories
 * per run, a person's emails per day, and how long someone may be away before
 * notifications stop. The module decides; the notification workflows send.
 *
 * @example
 * ```ts
 * const audience = new AudienceService();
 * const told = audience.notifies('focus', 1);
 * const active = audience.stillActive('2026-07-04', '2026-10-02');
 * const cap = STORIES_PER_FEED;
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export {
  DAILY_NOTIFICATION_EMAILS,
  INACTIVE_DAYS,
  STORIES_PER_FEED,
} from '@/domain/modules/audience/model';
export type {
  AudienceFilter,
  StoryScore,
} from '@/domain/modules/audience/model';
export type { AudiencePorts } from '@/domain/modules/audience/ports';
export { AudienceService } from '@/domain/modules/audience/service';
