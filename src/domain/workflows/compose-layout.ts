/**
 * @packageDocumentation
 *
 * Laying out a person's paper for one day: the stories of their feeds that day,
 * grouped into desks and sections, in the order their training, their reads and
 * the story clusters say. With a reader, the stories they read in other editions
 * are left out, and so are editions older than their auto-mark-read days. Muted
 * feeds stay out, and a feed filed under a section prints under its heading. A
 * custom edition's `pick` narrows the paper to its sections and stories.
 *
 * It reads the feeds, reading, filters, subscriptions, preferences and articles
 * of the people involved and changes nothing.
 */

import { compareText } from '@/domain/shared/intl';
import { layOut } from '@/domain/render/layout';
import { FeedFiling } from '@/domain/modules/subscriptions';
import { SectionTree } from '@/domain/modules/headings';
import type { HeadingsService } from '@/domain/modules/headings';
import type { ArticlesService } from '@/domain/modules/articles';
import type { FiltersService } from '@/domain/modules/filters';
import type { PreferencesService } from '@/domain/modules/preferences';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';
import type { DeskGroup, Layout } from '@/domain/render/layout';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';
import type { ReadingReadModel } from '@/domain/workflows/read-models/reading';

const feedFiling = new FeedFiling();
const sectionTree = new SectionTree();

/**
 * What a custom edition prints: the feeds of some sections (all of them when
 * `sectionIds` is empty) and, with `keep`, only the stories it accepts.
 */
export interface IssuePick {
  readonly sectionIds: readonly number[];
  readonly keep?: (articleId: number) => boolean;
}

/** Lays out a person's paper for a day. */
export class ComposeLayout {
  /**
   * @param feeds - the feeds read model, which lists feeds and cluster members
   * @param reading - the reading read model, which knows what the reader read
   * @param filters - the filters service, which holds the reader's training
   * @param subscriptions - the subscriptions service, which lists sections
   * @param preferences - the preferences service, which says how to lay out
   * @param articles - the articles service, which lists a source's stories
   */
  constructor(
    readonly feeds: FeedsReadModel,
    readonly reading: ReadingReadModel,
    readonly filters: FiltersService,
    readonly subscriptions: SubscriptionsService,
    readonly preferences: PreferencesService,
    readonly articles: ArticlesService,
    readonly headings: HeadingsService,
  ) {}

  /**
   * Lay out `ownerId`'s paper for `date`.
   *
   * @param ownerId - whose feeds are laid out
   * @param date - the day, YYYY-MM-DD
   * @param readerId - the reader the paper is laid out for, when someone reads it
   * @param pick - the custom edition's rules, when this is one
   * @returns the layout of the day's stories
   */
  async run(
    ownerId: number,
    date: string,
    readerId?: number,
    pick?: IssuePick,
  ): Promise<Layout> {
    const [all, reads, training, sections, prefs, prompted] = await Promise.all(
      [
        this.feeds.listFeeds(ownerId),
        readerId === undefined ? undefined : this.reading.readState(readerId),
        readerId === undefined ? [] : this.filters.listClassifiers(readerId),
        this.headings.listSections(ownerId),
        this.preferences.get(readerId ?? ownerId),
        readerId === undefined
          ? new Map<number, Set<number>>()
          : this.filters.promptMatches(readerId),
      ],
    );
    const picked = new Set(
      (pick?.sectionIds ?? []).flatMap((id) => [
        ...sectionTree.descendants(sections, id),
      ]),
    );
    const feeds = all.filter(
      (f) => !f.muted && (picked.size === 0 || feedFiling.filedIn(f, picked)),
    );
    const desks = await Promise.all(
      feeds.map(async (feed) => {
        const days =
          readerId === undefined
            ? undefined
            : feedFiling.autoMarkReadDays(
                feed,
                sections,
                prefs.auto_mark_read_days,
              );
        const oldest =
          days === undefined
            ? undefined
            : new Date(Date.now() - days * 86_400_000)
                .toISOString()
                .slice(0, 10);
        const stories = await this.articles.sourceArticles(
          feed.source_id,
          date,
        );
        return {
          feed,
          articles: stories
            .filter((a) => {
              const unread =
                !reads || reads.ids.has(a.id) || !reads.urls.has(a.url);
              const inWindow =
                !oldest || !a.edition || compareText(a.edition, oldest) >= 0;
              return unread && inWindow && (!pick?.keep || pick.keep(a.id));
            })
            .map((a) => {
              const ids = prompted.get(a.id);
              return ids ? { ...a, prompt_ids: ids } : a;
            }),
        };
      }),
    );
    const groups: DeskGroup[] = [
      { id: null, name: null },
      ...sections.map((s) => ({
        id: s.id,
        name: sectionTree.path(sections, s.id),
      })),
    ]
      .values()
      .map((group) => ({
        name: group.name,
        desks: desks
          .filter(({ feed }) =>
            group.id === null
              ? !sections.some((s) => s.id === feed.section_id)
              : feed.section_id === group.id,
          )
          .filter((desk) => desk.articles.length || !pick?.keep),
      }))
      .filter((group) => group.desks.length)
      .toArray();
    const clusterIds = desks.flatMap(({ articles }) =>
      articles.flatMap((a) => (a.cluster_id === null ? [] : [a.cluster_id])),
    );
    const outside =
      prefs.story_clustering && clusterIds.length > 0
        ? await this.feeds.clusterMembers(readerId ?? ownerId, clusterIds)
        : [];
    return layOut(
      groups,
      training,
      { clustering: prefs.story_clustering, mode: prefs.cluster_mode },
      outside,
    );
  }
}
