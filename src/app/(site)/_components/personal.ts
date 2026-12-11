import type { Data } from '@/domain/services';
import type { Personal } from '@/app/(site)/_components/section';

/**
 * The reader's training, level, reads, saves and shares, and how they like
 * clusters previewed, which mark their cards.
 */
export async function loadPersonal(
  repo: Data,
  userId: number,
): Promise<Personal> {
  const [training, saves, reads, prefs, feeds, prompted, shared] =
    await Promise.all([
      repo.filters.listClassifiers(userId),
      repo.models.reading.listSaves(userId),
      repo.models.reading.readState(userId),
      repo.preferences.get(userId),
      repo.models.feeds.listFeeds(userId),
      repo.filters.promptMatches(userId),
      repo.reading.sharedArticleIds(userId),
    ]);
  return {
    training,
    level: prefs.intelligence,
    markReadOnOpen: prefs.mark_read_on_open,
    markReadOnScroll: prefs.mark_read_on_scroll,
    prompted,
    sections: new Map(feeds.map((f) => [f.id, f.section_id])),
    read: reads.ids,
    saved: new Set(saves.map((s) => s.article.id)),
    shared,
    clusterExpanded: prefs.cluster_preview_style === 'expanded',
  };
}
