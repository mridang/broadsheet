/**
 * @packageDocumentation
 *
 * Following many feeds at once, from an OPML file or from topics: the feeds
 * are checked, the new ones followed and filed under sections (nested ones
 * for nested folders). It reads and changes the subscriptions and the feeds,
 * so it lives here rather than in either module.
 */

import { parseFeedInput, MAX_NAME_LENGTH } from '@/domain/api/feed-resource';
import type { HeadingsService } from '@/domain/modules/headings';
import type {
  ImportEntry,
  ImportProgress,
  ImportSummary,
} from '@/domain/modules/imports';
import type {
  SubscriptionsService,
  Feed,
} from '@/domain/modules/subscriptions';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';

/**
 * Follows a batch of feeds for one person, filing them under sections. It is
 * built from the subscriptions service for sections and the feeds read model.
 */
export class ImportFeeds {
  constructor(
    readonly subscriptions: SubscriptionsService,
    readonly feeds: FeedsReadModel,
    readonly headings: HeadingsService,
  ) {}

  /**
   * Follow every valid entry the person does not already follow. An entry
   * whose address, website or name matches a followed feed is skipped.
   *
   * @param uid - the person the feeds are followed for
   * @param entries - the feeds to follow, in file order
   * @returns what following them did, with the feeds newly followed
   */
  async run(
    uid: number,
    entries: readonly ImportEntry[],
  ): Promise<ImportSummary> {
    const all = await this.headings.listSections(uid);
    const sectionIds = new Map(
      all.map((s) => [`${s.parent_id ?? ''}/${s.name.toLowerCase()}`, s.id]),
    );
    const followed = await this.feeds.listFeeds(uid);
    const addresses = new Set(
      followed.map((f) => this.subscriptions.comparable(f.url)),
    );
    const sites = new Set(
      followed.flatMap((f) =>
        f.site_url ? [this.subscriptions.comparable(f.site_url)] : [],
      ),
    );
    const titles = new Set(
      followed.flatMap((f) => (f.title ? [f.title.trim().toLowerCase()] : [])),
    );
    const start: ImportProgress = {
      sectionIds,
      addresses,
      sites,
      titles,
      added: new Map<string, Feed>(),
      feeds: [],
      rejected: [],
      skipped: 0,
      sectionsAdded: 0,
    };
    const sectionFor = async (
      progress: ImportProgress,
      path: readonly string[],
    ): Promise<readonly [number | null, ImportProgress]> =>
      path.reduce<Promise<readonly [number | null, ImportProgress]>>(
        async (previous, raw) => {
          const [parent, current] = await previous;
          const name = raw.trim().slice(0, MAX_NAME_LENGTH);
          if (!name) {
            return [parent, current];
          }
          const key = `${parent ?? ''}/${name.toLowerCase()}`;
          const known = current.sectionIds.get(key);
          if (known !== undefined) {
            return [known, current];
          }
          const section = await this.headings.addSection(
            uid,
            name,
            undefined,
            parent,
          );
          return [
            section.id,
            {
              ...current,
              sectionIds: new Map([...current.sectionIds, [key, section.id]]),
              sectionsAdded: current.sectionsAdded + 1,
            },
          ];
        },
        Promise.resolve([null, progress] as const),
      );
    const importEntry = async (
      progress: ImportProgress,
      entry: ImportEntry,
    ): Promise<ImportProgress> => {
      const checked = parseFeedInput({ url: entry.url });
      if (!checked.ok) {
        return {
          ...progress,
          rejected: [
            ...progress.rejected,
            {
              url: entry.url.slice(0, 200),
              reason: checked.errors[0] ?? 'not valid.',
            },
          ],
        };
      }
      const address = this.subscriptions.comparable(checked.url);
      const site = this.subscriptions.comparable(entry.site_url);
      const again = progress.added.get(address);
      if (again) {
        const [sectionId, after] = await sectionFor(
          progress,
          entry.sections ?? [],
        );
        if (sectionId !== null && !again.section_ids.includes(sectionId)) {
          const filed =
            (await this.feeds.updateFeed(uid, again.id, {
              section_ids: [...again.section_ids, sectionId],
            })) ?? again;
          return {
            ...after,
            added: new Map([...after.added, [address, filed]]),
            feeds: after.feeds.map((f) => (f === again ? filed : f)),
          };
        }
        return after;
      }
      const name = entry.title?.trim().toLowerCase() ?? '';
      const knownFeed =
        progress.addresses.has(address) ||
        (site !== '' && progress.sites.has(site));
      if (
        knownFeed ||
        (name !== '' && progress.titles.has(name)) ||
        (await this.feeds.getFeedByUrl(uid, checked.url))
      ) {
        return { ...progress, skipped: progress.skipped + 1 };
      }
      const title = entry.title?.slice(0, MAX_NAME_LENGTH);
      const feed = await this.feeds.addFeed(uid, checked.url, title);
      if (!feed) {
        return {
          ...progress,
          rejected: [
            ...progress.rejected,
            { url: checked.url, reason: 'could not be added.' },
          ],
        };
      }
      const withFeed: ImportProgress = {
        ...progress,
        addresses: new Set([...progress.addresses, address]),
        titles:
          name === '' ? progress.titles : new Set([...progress.titles, name]),
        sites:
          site === '' ? progress.sites : new Set([...progress.sites, site]),
      };
      const [sectionId, after] = await sectionFor(
        withFeed,
        entry.sections ?? [],
      );
      const changes = {
        ...(sectionId === null ? {} : { section_id: sectionId }),
        ...(title && feed.title !== title ? { title } : {}),
      };
      const filed =
        Object.keys(changes).length > 0
          ? ((await this.feeds.updateFeed(uid, feed.id, changes)) ?? feed)
          : feed;
      return {
        ...after,
        feeds: [...after.feeds, filed],
        added: new Map([...after.added, [address, filed]]),
      };
    };
    const done = await entries.reduce<Promise<ImportProgress>>(
      async (previous, entry) => importEntry(await previous, entry),
      Promise.resolve(start),
    );
    return {
      added: done.feeds.length,
      skipped: done.skipped,
      sections_added: done.sectionsAdded,
      rejected: done.rejected,
      feeds: done.feeds,
    };
  }
}
