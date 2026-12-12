/**
 * @packageDocumentation
 *
 * The editor's note for a layout: the stories it covers and the text, or nothing
 * when the reader turned the note off or too few stories qualify. The stories
 * the previous issue's note covered are left out, so the same story is not
 * briefed twice in a row. Picking, sectioning and writing are the briefing and
 * composer modules' rules; this workflow only puts their results together.
 */

import { IssueDates } from '@/domain/modules/editions';
import type { BriefingService, Candidate } from '@/domain/modules/briefing';
import type { ArticlesService, Article } from '@/domain/modules/articles';
import type { ComposerService } from '@/domain/modules/composer';
import type { BriefedStory, SectionsService } from '@/domain/modules/sections';
import type { Entry } from '@/domain/modules/schedules';
import type { Layout } from '@/domain/render/layout';
import type { Preferences } from '@/domain/modules/preferences';
import type { BuildCandidates } from '@/domain/workflows/build-candidates';
import type { IssueArticles } from '@/domain/workflows/issue-articles';

const issueDates = new IssueDates();

/** Thirty days before a YYYY-MM-DD date. */
const monthBefore = (date: string): string => issueDates.daysBefore(date, 30);

/** Every story the layout prints, in print order, with what the layout says of it. */
const candidateEntries = (
  layout: Layout,
  byId: ReadonlyMap<number, Article>,
): Entry[] =>
  layout.groups.flatMap((g) =>
    g.desks.flatMap((d) =>
      d.stories.flatMap((s) => {
        const article = byId.get(s.id);
        return article
          ? [
              {
                article,
                also: s.also,
                coverage:
                  1 + new Set((s.siblings ?? []).map((x) => x.source)).size,
              },
            ]
          : [];
      }),
    ),
  );

/** The addresses of the stories a stored note covered. */
const coveredUrls = async (
  articles: ArticlesService,
  sections: SectionsService,
  stored: string | null | undefined,
): Promise<Set<string>> => {
  const ids = sections.parseStories(stored ?? null).map((s) => s.id);
  if (ids.length === 0) {
    return new Set();
  }
  const rows = await articles.articlesByIds(ids);
  return new Set(rows.map((a) => a.url));
};

/** Writes the editor's note for a layout, from the stories it prints. */
export class BriefingFor {
  /**
   * @param articles - the articles service, which reads the stories a note covers
   * @param sections - the sections service, which reads the stored list of stories
   * @param briefing - the briefing service, which picks the stories to cover
   * @param composer - the composer service, which writes the note
   * @param candidates - the build-candidates workflow, which scores each story
   * @param issueArticles - the issue-articles workflow, which looks up each story
   */
  constructor(
    readonly articles: ArticlesService,
    readonly sections: SectionsService,
    readonly briefing: BriefingService,
    readonly composer: ComposerService,
    readonly candidates: BuildCandidates,
    readonly issueArticles: IssueArticles,
  ) {}

  /**
   * The note for a layout: the stories it covers and the text, or nothing when
   * the reader turned the note off or too few stories qualify.
   *
   * @param readerId - the reader the note is for
   * @param layout - the layout the note covers
   * @param date - the day of the layout, YYYY-MM-DD
   * @param prefs - the reader's preferences, which say how to pick and write
   * @param previous - the stored list of stories the previous note covered
   * @returns the note's text, the stories it covers and how many stories print
   */
  async run(
    readerId: number,
    layout: Layout,
    date: string,
    prefs: Preferences,
    previous?: string | null,
  ): Promise<{
    readonly briefing: string | null;
    readonly briefed: readonly BriefedStory[];
    readonly stories: number;
  }> {
    const byId = await this.issueArticles.run(layout);
    if (!prefs.briefing_enabled) {
      return { briefing: null, briefed: [], stories: byId.size };
    }
    const candidates: Candidate[] = await this.candidates.run(
      readerId,
      candidateEntries(layout, byId),
      monthBefore(date),
      await coveredUrls(this.articles, this.sections, previous),
    );
    const picks = this.briefing.selectStories(candidates, prefs);
    const briefing = await this.composer.writeBriefing(picks, prefs, date);
    return {
      briefing,
      briefed: briefing
        ? picks.map((p) => ({
            id: p.candidate.article.id,
            category: p.category,
          }))
        : [],
      stories: byId.size,
    };
  }
}
