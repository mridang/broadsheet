/**
 * @packageDocumentation
 *
 * The candidates a note picks from: each story an entry names, with what the
 * reader's training and reads say about it, how often its source published
 * this month, and whether the reader already follows the source. The daily
 * issue's note and the scheduled briefing both pick from these. The workflow
 * reads three modules and changes nothing.
 */

import { hostOf, matches, verdict } from '@/domain/render/tiers';
import type { Training } from '@/domain/render/tiers';
import type { ArticlesService, Article } from '@/domain/modules/articles';
import type { FiltersService } from '@/domain/modules/filters';
import type { Entry } from '@/domain/modules/schedules';
import type { ReadingReadModel } from '@/domain/workflows/read-models/reading';
import type { Candidate } from '@/domain/modules/briefing';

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

/** Builds the candidates a note picks from, for one reader. */
export class BuildCandidates {
  /**
   * @param filters - the filters service, which holds the reader's training
   * @param reading - the reading read model, which knows what they read and follow
   * @param articles - the articles service, which counts each source's stories
   */
  constructor(
    readonly filters: FiltersService,
    readonly reading: ReadingReadModel,
    readonly articles: ArticlesService,
  ) {}

  /**
   * Candidates for a note from these entries: the reader's training, reads
   * and how often each source published since `monthStart` (YYYY-MM-DD,
   * thirty days back) decide each one's place. Disliked stories and those at
   * addresses in `covered` are left out.
   *
   * @param readerId - the reader the note is for
   * @param entries - the stories to choose from, with what their cluster says
   * @param monthStart - the first day of the thirty days the counts cover
   * @param covered - addresses an earlier note already covered
   * @returns the stories that are not disliked or covered, with their signals
   */
  async run(
    readerId: number,
    entries: readonly Entry[],
    monthStart: string,
    covered: ReadonlySet<string> = new Set(),
  ): Promise<Candidate[]> {
    const [training, reads, readSources] = await Promise.all([
      this.filters.listClassifiers(readerId),
      this.reading.readState(readerId),
      this.reading.readSourceIds(readerId),
    ]);
    const kept = entries.filter(
      ({ article }) =>
        !covered.has(article.url) && verdict(article, training) >= 0,
    );
    const monthly = await this.articles.sourceCounts(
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
}
