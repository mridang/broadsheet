/**
 * @packageDocumentation
 *
 * Writing a reader's briefing for one slot and local date: the stories fetched
 * in the window the frequency reads, minus those an earlier briefing covered,
 * picked and written by the model. One briefing is kept per slot and local
 * date, so asking again replaces it. The workflow holds no rules of its own:
 * the schedule, the picks, the sections and the note come from the modules
 * and workflows it is built from.
 */

import { MIN_BRIEFED } from '@/domain/modules/briefing';
import { LOOKBACK_HOURS } from '@/domain/modules/schedules';
import type { BriefingService } from '@/domain/modules/briefing';
import type { ArticlesService } from '@/domain/modules/articles';
import type { ComposerService } from '@/domain/modules/composer';
import type { EditionsService } from '@/domain/modules/editions';
import type { PreferencesService } from '@/domain/modules/preferences';
import type {
  SchedulesService,
  Slot,
  Written,
} from '@/domain/modules/schedules';
import type { SectionsService } from '@/domain/modules/sections';
import type { BuildCandidates } from '@/domain/workflows/build-candidates';
import type { GatherExtraSections } from '@/domain/workflows/gather-extra-sections';
import type { ReadBriefingSources } from '@/domain/workflows/read-briefing-sources';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type {
  Candidate,
  CustomSection,
  GlobalSection,
} from '@/domain/shared/shapes';

/** The addresses of the stories these stored story lists covered. */
async function coveredUrls(
  articles: ArticlesService,
  sections: SectionsService,
  stored: readonly (string | null | undefined)[],
): Promise<Set<string>> {
  const ids = stored.flatMap((s) =>
    sections.parseStories(s ?? null).map((b) => b.id),
  );
  if (ids.length === 0) {
    return new Set();
  }
  const rows = await articles.articlesByIds(ids);
  return new Set(rows.map((a) => a.url));
}

/** Writes and stores the briefings of readers, one slot and day at a time. */
export class WriteScheduledBriefing {
  /**
   * The services and workflows a briefing is written from, in this order:
   * schedules, sections, briefing, composer, preferences, sources, feeds,
   * articles, editions, candidates, extras.
   */
  constructor(
    readonly schedules: SchedulesService,
    readonly sections: SectionsService,
    readonly briefing: BriefingService,
    readonly composer: ComposerService,
    readonly preferences: PreferencesService,
    readonly sources: ReadBriefingSources,
    readonly feeds: FeedsReadModel,
    readonly articles: ArticlesService,
    readonly editions: EditionsService,
    readonly candidates: BuildCandidates,
    readonly extras: GatherExtraSections,
  ) {}

  /**
   * Write and store a reader's briefing for `slot` on `localDate`, reading the
   * stories fetched in the window before `now`. Nothing is stored when too few
   * stories qualify; a briefing the model could not write is stored as failed.
   *
   * @param userId - the reader the briefing is for
   * @param slot - the slot of the reader's day it is for
   * @param localDate - the reader's local date, YYYY-MM-DD
   * @param now - the moment of writing
   * @returns what was stored, or why nothing was
   */
  async run(
    userId: number,
    slot: Slot,
    localDate: string,
    now: Date = new Date(),
  ): Promise<Written> {
    const prefs = await this.preferences.get(userId);
    const start = new Date(
      now.getTime() - LOOKBACK_HOURS[prefs.briefing_frequency] * 3_600_000,
    );
    const since = this.schedules.sqliteTime(start);
    const sources = await this.sources.run(userId, prefs.briefing_sources);
    const covered = await coveredUrls(
      this.articles,
      this.sections,
      await this.editions.briefedSince(userId, since, {
        slot,
        date: localDate,
      }),
    );
    const articles = await this.feeds.briefingArticles(userId, since, sources);
    const monthStart = new Date(now.getTime() - 30 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    const candidates = await this.candidates.run(
      userId,
      this.schedules.clusterEntries(articles),
      monthStart,
      covered,
    );
    const extraArticles = await this.extras.run(userId, prefs, since);
    const extra = new Map<CustomSection | GlobalSection, Candidate[]>(
      await Promise.all(
        Array.from(
          extraArticles,
          async ([key, list]): Promise<
            [CustomSection | GlobalSection, Candidate[]]
          > => [
            key,
            await this.candidates.run(
              userId,
              this.schedules.clusterEntries(list),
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
    const picks = this.briefing.selectStories(
      candidates,
      prefs,
      extra,
      minimum,
    );
    if (picks.length === 0) {
      return {
        replaced: false,
        skipped: 'Too few stories.',
      };
    }
    const previous = await this.editions.findBriefing(userId, slot, localDate);
    const composed = await this.composer.composeBriefing(
      picks,
      prefs,
      localDate,
    );
    const briefing = await this.editions.saveBriefing({
      user_id: userId,
      slot,
      local_date: localDate,
      frequency: prefs.briefing_frequency,
      period_start: start.toISOString(),
      title: this.schedules.briefingTitle(
        slot,
        this.schedules.preferredSlot(prefs.briefing_time).at,
        prefs.briefing_frequency,
        localDate,
      ),
      summary: composed.text,
      stories: JSON.stringify(
        picks.map((p) => ({
          id: p.candidate.article.id,
          category: p.category,
        })),
      ),
      sections: JSON.stringify(this.sections.sectionsOf(picks, prefs)),
      status: composed.text ? 'complete' : 'failed',
      error: composed.text ? null : 'Summary generation failed.',
      model: composed.model,
      tokens: composed.tokens,
      seconds: composed.seconds,
    });
    return { briefing, replaced: previous !== undefined };
  }
}
