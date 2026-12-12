/**
 * @packageDocumentation
 *
 * The rules of a briefing schedule: which slots a reader's briefings come at
 * on a day, which are due at a moment on the reader's own clock, and how a
 * slot is titled. Each answer is a pure function of its inputs and of the
 * text rules the ports supply.
 */

import {
  GRACE_MINUTES,
  LEAD_MINUTES,
  SLOTS,
} from '@/domain/modules/schedules/model';
import type {
  BriefingFrequency,
  Entry,
  FixedSlot,
  LocalTime,
  PreferredSlot,
  Slot,
  StoryArticle,
} from '@/domain/modules/schedules/model';
import type {
  SchedulePreferences,
  SchedulesPorts,
} from '@/domain/modules/schedules/ports';

const CLOCK_MINUTES_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/u;

/** Briefing schedules: slots, due times, titles and the entries they group. */
export class SchedulesService {
  constructor(readonly ports: SchedulesPorts) {}

  /** Whether `zone` is an IANA time zone this runtime knows. */
  isTimeZone(zone: string): boolean {
    try {
      return (
        new Intl.DateTimeFormat('en-US', { timeZone: zone }) instanceof
        Intl.DateTimeFormat
      );
    } catch {
      return false;
    }
  }

  /** `now` on the clock of `zone`, or UTC when this runtime does not know it. */
  localTime(now: Date, zone: string): LocalTime {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: this.isTimeZone(zone) ? zone : 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      hourCycle: 'h23',
    }).formatToParts(now);
    const part = (type: string) =>
      parts.find((p) => p.type === type)?.value ?? '';
    return {
      date: `${part('year')}-${part('month')}-${part('day')}`,
      minutes: Number(part('hour')) * 60 + Number(part('minute')),
      weekday: part('weekday').toLowerCase().slice(0, 3),
    };
  }

  /** Minutes after midnight for a time written HH:MM, or undefined. */
  clockMinutes(time: string): number | undefined {
    const m = CLOCK_MINUTES_PATTERN.exec(time);
    return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
  }

  /** The slot and time the reader prefers (`auto` is the morning). */
  preferredSlot(time: string): PreferredSlot {
    const custom = this.clockMinutes(time);
    if (custom !== undefined) {
      return { slot: 'custom', at: custom };
    }
    const fixed: FixedSlot =
      time === 'afternoon' || time === 'evening' ? time : 'morning';
    return { slot: fixed, at: SLOTS[fixed] };
  }

  /**
   * The slots a reader's briefings come at on a day: the preferred one (weekly
   * only on the chosen weekday), the morning and the preferred one (the
   * afternoon when that is the morning) twice a day, or all three when thrice.
   */
  slotsFor(
    prefs: Pick<
      SchedulePreferences,
      'briefing_frequency' | 'briefing_time' | 'briefing_day'
    >,
    weekday: string,
  ): { readonly slot: Slot; readonly at: number }[] {
    const preferred = this.preferredSlot(prefs.briefing_time);
    switch (prefs.briefing_frequency) {
      case 'weekly': {
        return weekday === prefs.briefing_day ? [preferred] : [];
      }
      case 'twice_daily': {
        return [
          { slot: 'morning', at: SLOTS.morning },
          preferred.slot === 'morning'
            ? { slot: 'afternoon', at: SLOTS.afternoon }
            : preferred,
        ];
      }
      case 'thrice_daily': {
        return (['morning', 'afternoon', 'evening'] as const).map((slot) => ({
          slot,
          at: SLOTS[slot],
        }));
      }
      default: {
        return [preferred];
      }
    }
  }

  /**
   * The slots due at `now`: from {@link LEAD_MINUTES} before to
   * {@link GRACE_MINUTES} after their time on the reader's clock. Empty when
   * briefings are off.
   */
  dueSlots(
    prefs: Pick<
      SchedulePreferences,
      | 'briefing_enabled'
      | 'briefing_frequency'
      | 'briefing_time'
      | 'briefing_day'
      | 'timezone'
    >,
    now: Date,
  ): { readonly slot: Slot; readonly date: string }[] {
    if (!prefs.briefing_enabled) {
      return [];
    }
    const local = this.localTime(now, prefs.timezone);
    return this.slotsFor(prefs, local.weekday)
      .filter(
        ({ at }) =>
          local.minutes >= at - LEAD_MINUTES &&
          local.minutes < at + GRACE_MINUTES,
      )
      .map(({ slot }) => ({ slot, date: local.date }));
  }

  /** The slot a reader is in at `now`, for a briefing they ask for. */
  currentSlot(now: Date, zone: string): FixedSlot {
    const { minutes } = this.localTime(now, zone);
    if (minutes >= SLOTS.evening) {
      return 'evening';
    }
    if (minutes >= SLOTS.afternoon) {
      return 'afternoon';
    }
    return 'morning';
  }

  /** The title, such as "Morning Daily Briefing — Sunday, November 1, 2026". */
  briefingTitle(
    slot: Slot,
    at: number,
    frequency: BriefingFrequency,
    localDate: string,
  ): string {
    const part: string =
      slot === 'custom'
        ? ((['evening', 'afternoon'] as const).find((s) => at >= SLOTS[s]) ??
          'morning')
        : slot;
    return `${part[0]?.toUpperCase()}${part.slice(1)} ${frequency === 'weekly' ? 'Weekly' : 'Daily'} Briefing — ${this.ports.format.formatEdition(localDate)}`;
  }

  /** A moment as SQLite's `datetime('now')` writes it. */
  sqliteTime(at: Date): string {
    return at.toISOString().slice(0, 19).replace('T', ' ');
  }

  /** Entries for stories read alone: the other sources that carried each story. */
  clusterEntries(list: readonly StoryArticle[]): Entry[] {
    const byCluster = Map.groupBy(
      list.filter((a) => a.cluster_id !== null),
      (a) => a.cluster_id,
    );
    return list.map((article) => {
      const group =
        article.cluster_id === null
          ? []
          : (byCluster.get(article.cluster_id) ?? []);
      return {
        article,
        coverage: Math.max(1, new Set(group.map((a) => a.source_id)).size),
        also: [
          ...new Set(
            group
              .filter((a) => a.id !== article.id)
              .map((a) => a.source || this.ports.format.hostOf(a.url)),
          ),
        ],
      };
    });
  }
}
