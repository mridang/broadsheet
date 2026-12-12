/**
 * @packageDocumentation
 *
 * Briefings on a schedule, as NewsBlur sends them: daily, twice or three
 * times a day, or weekly, at a slot of the reader's own day (morning 08:30,
 * afternoon 12:30, evening 17:00, or a time they pick), in their time zone.
 * A briefing reads the stories fetched since the last one could have been
 * (a day, 12 or 8 hours, a week), leaves out stories an earlier briefing in
 * that window covered, and is written as {@link selectStories} and
 * {@link composeBriefing} say. One briefing is kept per slot and local date;
 * asking for one again replaces it.
 */
import {
  GLOBAL_SECTIONS,
  LONG_READ,
  MIN_BRIEFED,
  composeBriefing,
  customSection,
  parseBriefedStories,
  sectionOn,
  sectionsOf,
  selectStories,
  wordCount,
} from '@/domain/briefing';
import { dataServices } from '@/domain/services';
import { sectionAndDescendants } from '@/domain/shapes';
import { formatEdition, hostOf, matches, verdict } from '@/domain/render/tiers';
import type { Data } from '@/domain/services';
import type {
  Candidate,
  Choice,
  CustomSection,
  GlobalSection,
} from '@/domain/briefing';
import type { Article, Preferences, StoredBriefing } from '@/domain/shapes';
import type { Training } from '@/domain/render/tiers';
import type { Database } from '@/domain/db/client';

const CLOCK_MINUTES_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/u;
const SOURCES_FOR_PATTERN = /^section:([1-9]\d*)$/u;
const EXTRA_SECTIONS_PATTERN = /\s+/u;

/** The fixed slots of a reader's day, as minutes after midnight. */
export const SLOTS = {
  morning: 8 * 60 + 30,
  afternoon: 12 * 60 + 30,
  evening: 17 * 60,
} as const;
export type FixedSlot = keyof typeof SLOTS;
/** A slot: one of the fixed ones, or `custom` at the reader's own time. */
export type Slot = FixedSlot | 'custom';

/** How long before its slot a briefing is written, and how long after it may be. */
export const LEAD_MINUTES = 5;
export const GRACE_MINUTES = 55;

/** How far back a briefing reads, in hours, by how often it comes. */
export const LOOKBACK_HOURS: Record<Preferences['briefing_frequency'], number> =
  {
    daily: 24,
    twice_daily: 12,
    thrice_daily: 8,
    weekly: 7 * 24,
  };

/** A moment as the reader's clock and calendar show it. */
export interface LocalTime {
  /** YYYY-MM-DD. */
  readonly date: string;
  /** Minutes after local midnight. */
  readonly minutes: number;
  /** `sun` to `sat`. */
  readonly weekday: string;
}

/** Whether `zone` is an IANA time zone this runtime knows. */
export function isTimeZone(zone: string): boolean {
  try {
    return (
      new Intl.DateTimeFormat('en-US', { timeZone: zone }) instanceof
      Intl.DateTimeFormat
    );
  } catch {
    return false;
  }
}

/** `now` on the clock of `zone` (UTC when the zone is not one). */
export function localTime(now: Date, zone: string): LocalTime {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: isTimeZone(zone) ? zone : 'UTC',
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
export function clockMinutes(time: string): number | undefined {
  const m = CLOCK_MINUTES_PATTERN.exec(time);
  return m ? Number(m[1]) * 60 + Number(m[2]) : undefined;
}

/** A slot and the minute of the day it is delivered. */
interface PreferredSlot {
  readonly slot: Slot;
  readonly at: number;
}

/** The slot and time the reader prefers (`auto` is the morning). */
export function preferredSlot(time: string): PreferredSlot {
  const custom = clockMinutes(time);
  if (custom !== undefined) {
    return { slot: 'custom', at: custom };
  }
  const fixed: FixedSlot =
    time === 'afternoon' || time === 'evening' ? time : 'morning';
  return { slot: fixed, at: SLOTS[fixed] };
}

/**
 * The slots a reader's briefings come at on a day: the preferred one for a
 * daily or weekly briefing (weekly only on the chosen weekday), the morning
 * and the preferred one (the afternoon when that is the morning) twice a
 * day, and all three fixed slots three times a day.
 */
export function slotsFor(
  prefs: Pick<
    Preferences,
    'briefing_frequency' | 'briefing_time' | 'briefing_day'
  >,
  weekday: string,
): { readonly slot: Slot; readonly at: number }[] {
  const preferred = preferredSlot(prefs.briefing_time);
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
 * The slots due for a reader at `now`: those whose time is from
 * {@link LEAD_MINUTES} before to {@link GRACE_MINUTES} after the reader's
 * local time, with the local date each is for.
 */
export function dueSlots(
  prefs: Pick<
    Preferences,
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
  const local = localTime(now, prefs.timezone);
  return slotsFor(prefs, local.weekday)
    .filter(
      ({ at }) =>
        local.minutes >= at - LEAD_MINUTES &&
        local.minutes < at + GRACE_MINUTES,
    )
    .map(({ slot }) => ({ slot, date: local.date }));
}

/** The slot a reader is in at `now`, for a briefing they ask for. */
export function currentSlot(now: Date, zone: string): FixedSlot {
  const { minutes } = localTime(now, zone);
  if (minutes >= SLOTS.evening) {
    return 'evening';
  }
  if (minutes >= SLOTS.afternoon) {
    return 'afternoon';
  }
  return 'morning';
}

/** "Morning Daily Briefing — Sunday, November 1, 2026", by slot and day. */
export function briefingTitle(
  slot: Slot,
  at: number,
  frequency: Preferences['briefing_frequency'],
  localDate: string,
): string {
  const part: string =
    slot === 'custom'
      ? ((['evening', 'afternoon'] as const).find((s) => at >= SLOTS[s]) ??
        'morning')
      : slot;
  const kind = frequency === 'weekly' ? 'Weekly' : 'Daily';
  return `${part[0]?.toUpperCase()}${part.slice(1)} ${kind} Briefing — ${formatEdition(localDate)}`;
}

/** A moment as SQLite's `datetime('now')` writes it. */
export function sqliteTime(at: Date): string {
  return at.toISOString().slice(0, 19).replace('T', ' ');
}

/** The classifiers that like a story, as `kind: value`. */
function likedBy(a: Article, training: readonly Training[]): string[] {
  return training
    .values()
    .filter((c) => c.score > 0 && matches(a, c))
    .map((c) => `${c.kind}: ${c.value}`)
    .toArray();
}

/** Whether a classifier likes the story's source. */
function sourceLiked(a: Article, training: readonly Training[]): boolean {
  return training.some(
    (c) =>
      c.kind === 'source' &&
      c.score > 0 &&
      matches({ title: null, source: a.source || hostOf(a.url) }, c),
  );
}

/** A story to decorate, with what its cluster says about it. */
export interface Entry {
  readonly article: Article;
  readonly also?: readonly string[];
  readonly coverage?: number;
}

/**
 * Candidates for a note from these entries: the reader's training, reads
 * and how often each source published since `monthStart` (YYYY-MM-DD,
 * thirty days back) decide each one's place. Disliked
 * stories and those at addresses in `covered` are left out.
 */
export async function toCandidates(
  repo: Data,
  readerId: number,
  entries: readonly Entry[],
  monthStart: string,
  covered: ReadonlySet<string> = new Set(),
): Promise<Candidate[]> {
  const [training, reads, readSources] = await Promise.all([
    repo.filters.listClassifiers(readerId),
    repo.models.reading.readState(readerId),
    repo.models.reading.readSourceIds(readerId),
  ]);
  const kept = entries.filter(
    ({ article }) =>
      !covered.has(article.url) && verdict(article, training) >= 0,
  );
  const monthly = await repo.articles.sourceCounts(
    kept.map(({ article }) => article.source_id),
    monthStart,
  );
  return kept.map(({ article: a, also = [], coverage = 1 }) => ({
    article: a,
    liked: verdict(a, training) > 0,
    source_liked: sourceLiked(a, training),
    matches: likedBy(a, training),
    read: reads.ids.has(a.id),
    coverage,
    also,
    monthly: monthly.get(a.source_id) ?? 0,
    followed_up: readSources.has(a.source_id),
  }));
}

/**
 * Entries for stories read alone, with what their cluster says: the other
 * sources in the same set that carried the story.
 */
export function clusterEntries(list: readonly Article[]): Entry[] {
  const byCluster = Map.groupBy(
    list.filter((a) => a.cluster_id !== null),
    (a) => a.cluster_id,
  );
  return list.map((article) => {
    const group =
      article.cluster_id === null
        ? []
        : (byCluster.get(article.cluster_id) ?? []);
    const name = (a: Article) => a.source || hostOf(a.url);
    return {
      article,
      coverage: Math.max(1, new Set(group.map((a) => a.source_id)).size),
      also: [
        ...new Set(
          group.filter((a) => a.id !== article.id).map((a) => name(a)),
        ),
      ],
    };
  });
}

/** The addresses of the stories these stored story lists covered. */
export async function coveredUrls(
  repo: Data,
  stored: readonly (string | null | undefined)[],
): Promise<Set<string>> {
  const ids = stored.flatMap((s) =>
    parseBriefedStories(s ?? null).map((b) => b.id),
  );
  if (ids.length === 0) {
    return new Set();
  }
  const articles = await repo.articles.articlesByIds(ids);
  return new Set(articles.map((a) => a.url));
}

/** The source ids a briefing reads: all, or one section's and its nested ones'. */
async function sourcesFor(
  repo: Data,
  userId: number,
  sources: string,
): Promise<number[] | undefined> {
  const m = SOURCES_FOR_PATTERN.exec(sources);
  if (!m) {
    return undefined;
  }
  const sections = await repo.subscriptions.listSections(userId);
  const ids = sectionAndDescendants(sections, Number(m[1]));
  const feeds = await repo.models.feeds.listFeeds(userId);
  return feeds
    .filter((f) => f.section_id !== null && ids.has(f.section_id))
    .map((f) => f.source_id);
}

/** The stories for the keyword and site-wide sections. */
async function extraSections(
  repo: Data,
  userId: number,
  prefs: Preferences,
  since: string,
): Promise<Map<CustomSection | GlobalSection, Article[]>> {
  const custom = await Promise.all(
    Array.from(
      prefs.briefing_prompts.entries(),
      async ([index, prompt]): Promise<[CustomSection, Article[]][]> => {
        const key = customSection(index);
        if (!sectionOn(key, prefs) || !prompt.trim()) {
          return [];
        }
        // A phrase search first, then every word of three letters or more.
        const phrase = await repo.models.feeds.searchSince(
          userId,
          prompt,
          since,
        );
        const words = prompt
          .split(EXTRA_SECTIONS_PATTERN)
          .filter((w) => w.length >= 3);
        return [
          [
            key,
            phrase.length === 0 && words.length > 0
              ? await repo.models.feeds.searchSince(
                  userId,
                  words.join(' '),
                  since,
                )
              : phrase,
          ],
        ];
      },
    ),
  );
  const want = (key: GlobalSection) => sectionOn(key, prefs);
  const any = GLOBAL_SECTIONS.some((key) => want(key));
  const [read, saved, shared] = await Promise.all([
    any ? repo.models.reading.popularArticles('reads', since, 12) : [],
    any ? repo.models.reading.popularArticles('saves', since, 12) : [],
    want('global_shared')
      ? repo.models.reading.popularArticles('shares', since, 12)
      : [],
  ]);
  const savedIds = new Set(saved.map((s) => s.article.id));
  const global: [GlobalSection, Article[]][] = [
    ['widely_read', read.map((r) => r.article)],
    [
      'long_reads',
      read.map((r) => r.article).filter((a) => wordCount(a) >= LONG_READ),
    ],
    [
      'good_reads',
      read.map((r) => r.article).filter((a) => savedIds.has(a.id)),
    ],
    ['global_shared', shared.map((s) => s.article)],
  ];
  const entries: [CustomSection | GlobalSection, Article[]][] = custom.flat();
  return new Map([entries, global.filter(([key]) => want(key))].flat());
}

/** What writing a briefing did. */
export interface Written {
  readonly briefing?: StoredBriefing;
  /** Whether it replaced one already stored for the slot and day. */
  readonly replaced: boolean;
  /** Why none was written, when none was. */
  readonly skipped?: string;
}

/**
 * Write and store a reader's briefing for `slot` on `localDate`, reading the
 * stories fetched in the window before `now`. Nothing is stored when too few
 * stories qualify; a briefing the model could not write is stored as failed.
 */
export async function writeScheduledBriefing(
  db: Database,
  env: CloudflareEnv,
  userId: number,
  slot: Slot,
  localDate: string,
  now: Date = new Date(),
): Promise<Written> {
  const repo = dataServices(db);
  const prefs = await repo.preferences.get(userId);
  const start = new Date(
    now.getTime() - LOOKBACK_HOURS[prefs.briefing_frequency] * 3_600_000,
  );
  const since = sqliteTime(start);
  const sources = await sourcesFor(repo, userId, prefs.briefing_sources);
  const covered = await coveredUrls(
    repo,
    await repo.editions.briefedSince(userId, since, { slot, date: localDate }),
  );
  const articles = await repo.models.feeds.briefingArticles(
    userId,
    since,
    sources,
  );
  const monthStart = new Date(now.getTime() - 30 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const candidates = await toCandidates(
    repo,
    userId,
    clusterEntries(articles),
    monthStart,
    covered,
  );
  const extraArticles = await extraSections(repo, userId, prefs, since);
  const extra = new Map<CustomSection | GlobalSection, Candidate[]>(
    await Promise.all(
      Array.from(
        extraArticles,
        async ([key, list]): Promise<
          [CustomSection | GlobalSection, Candidate[]]
        > => [
          key,
          await toCandidates(
            repo,
            userId,
            clusterEntries(list),
            monthStart,
            covered,
          ),
        ],
      ),
    ),
  );
  const minimum =
    prefs.briefing_frequency === 'twice_daily' ||
    prefs.briefing_frequency === 'thrice_daily'
      ? 1
      : MIN_BRIEFED;
  const picks = selectStories(candidates, prefs, extra, minimum);
  if (picks.length === 0) {
    return {
      replaced: false,
      skipped: 'Too few stories.',
    };
  }
  const previous = await repo.editions.findBriefing(userId, slot, localDate);
  const composed = await composeBriefing(env, picks, prefs, localDate);
  const briefing = await repo.editions.saveBriefing({
    user_id: userId,
    slot,
    local_date: localDate,
    frequency: prefs.briefing_frequency,
    period_start: start.toISOString(),
    title: briefingTitle(
      slot,
      preferredSlot(prefs.briefing_time).at,
      prefs.briefing_frequency,
      localDate,
    ),
    summary: composed.text,
    stories: JSON.stringify(storiesOf(picks)),
    sections: JSON.stringify(sectionsOf(picks, prefs)),
    status: composed.text ? 'complete' : 'failed',
    error: composed.text ? null : 'Summary generation failed.',
    model: composed.model,
    tokens: composed.tokens,
    seconds: composed.seconds,
  });
  return { briefing, replaced: previous !== undefined };
}

/** What a stored briefing keeps about its picks. */
function storiesOf(picks: readonly Choice[]) {
  return picks.map((p) => ({
    id: p.candidate.article.id,
    category: p.category,
  }));
}
