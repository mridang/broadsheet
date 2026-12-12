/**
 * @packageDocumentation
 *
 * When a reader's briefing is due. A briefing comes at one of the fixed slots
 * of the reader's day (morning 08:30, afternoon 12:30, evening 17:00) or at a
 * time they pick, in their own time zone; daily, twice or three times a day,
 * or weekly on one weekday. The module answers those questions and nothing
 * else: it reads no table, so the stories a briefing writes about and the
 * writing itself live in the workflows that use it. The host name and the
 * edition title come in through a port.
 *
 * @example
 * ```ts
 * const schedules = new SchedulesService({
 *   format: { hostOf, formatEdition },
 * });
 * const due = schedules.dueSlots(prefs, new Date());
 * const { slot } = schedules.preferredSlot(prefs.briefing_time);
 * ```
 */

export {
  GRACE_MINUTES,
  LEAD_MINUTES,
  LOOKBACK_HOURS,
  SLOTS,
} from '@/domain/modules/schedules/model';
export type {
  BriefingFrequency,
  Entry,
  FixedSlot,
  LocalTime,
  PreferredSlot,
  Slot,
  StoryArticle,
  Written,
  WrittenBriefing,
} from '@/domain/modules/schedules/model';
export type {
  SchedulePreferences,
  ScheduleFormatting,
  SchedulesPorts,
} from '@/domain/modules/schedules/ports';
export { SchedulesService } from '@/domain/modules/schedules/service';
