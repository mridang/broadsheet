/**
 * @packageDocumentation
 *
 * The stories for a briefing's sections beyond the personal ones: the reader's
 * own keyword sections (a search of their feeds, falling back to the longest
 * words of the prompt) and the site-wide ones (widely read, long reads, good
 * reads, shared). It reads the feeds and reading read models and changes
 * nothing. Only the sections the reader has switched on are searched.
 */

import { LONG_READ, StoryLength } from '@/domain/modules/briefing';
import { GLOBAL_SECTIONS } from '@/domain/modules/sections';
import type {
  SectionsService,
  CustomSection,
  GlobalSection,
} from '@/domain/modules/sections';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { ReadingReadModel } from '@/domain/workflows/read-models/reading';
import type { Article } from '@/domain/modules/articles';
import type { Preferences } from '@/domain/modules/preferences';

const storyLength = new StoryLength();

const EXTRA_SECTIONS_PATTERN = /\s+/u;

/** Gathers the keyword and site-wide sections a briefing can carry. */
export class GatherExtraSections {
  /**
   * @param sections - the sections service, which says which sections are on
   * @param feeds - the feeds read model, which searches a reader's stories
   * @param reading - the reading read model, which ranks the site's stories
   */
  constructor(
    readonly sections: SectionsService,
    readonly feeds: FeedsReadModel,
    readonly reading: ReadingReadModel,
  ) {}

  /**
   * The stories each switched-on extra section holds, since `since`. A keyword
   * section that finds nothing with its whole phrase tries its longer words.
   *
   * @param userId - the reader whose feeds and keywords are searched
   * @param prefs - the reader's preferences, which say which sections are on
   * @param since - the start of the window, as SQLite writes a moment
   * @returns the stories of each section that is on, keyed by section
   */
  async run(
    userId: number,
    prefs: Preferences,
    since: string,
  ): Promise<Map<CustomSection | GlobalSection, Article[]>> {
    const custom = await Promise.all(
      Array.from(
        prefs.briefing_prompts.entries(),
        async ([index, prompt]): Promise<[CustomSection, Article[]][]> => {
          const key = this.sections.customSection(index);
          if (!this.sections.sectionOn(key, prefs) || !prompt.trim()) {
            return [];
          }
          const phrase = await this.feeds.searchSince(userId, prompt, since);
          const words = prompt
            .split(EXTRA_SECTIONS_PATTERN)
            .filter((w) => w.length >= 3);
          return [
            [
              key,
              phrase.length === 0 && words.length > 0
                ? await this.feeds.searchSince(userId, words.join(' '), since)
                : phrase,
            ],
          ];
        },
      ),
    );
    const want = (key: GlobalSection) => this.sections.sectionOn(key, prefs);
    const any = GLOBAL_SECTIONS.some((key) => want(key));
    const [read, saved, shared] = await Promise.all([
      any ? this.reading.popularArticles('reads', since, 12) : [],
      any ? this.reading.popularArticles('saves', since, 12) : [],
      want('global_shared')
        ? this.reading.popularArticles('shares', since, 12)
        : [],
    ]);
    const savedIds = new Set(saved.map((s) => s.article.id));
    const global: [GlobalSection, Article[]][] = [
      ['widely_read', read.map((r) => r.article)],
      [
        'long_reads',
        read
          .map((r) => r.article)
          .filter((a) => storyLength.words(a) >= LONG_READ),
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
}
