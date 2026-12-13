/**
 * @packageDocumentation
 *
 * Which feeds a briefing reads: all of the reader's sources, or those in one
 * of their sections and the sections nested under it. It reads the
 * subscriptions module and the feeds read model and changes nothing.
 */

import { SectionTree } from '@/domain/modules/headings';
import type { HeadingsService } from '@/domain/modules/headings';
import type { SubscriptionsService } from '@/domain/modules/subscriptions';
import type { FeedsReadModel } from '@/domain/workflows/read-models/feeds';

const sectionTree = new SectionTree();

const SOURCES_FOR_PATTERN = /^section:([1-9]\d*)$/u;

/** Reads the source ids a briefing's `briefing_sources` setting names. */
export class ReadBriefingSources {
  /**
   * @param subscriptions - the subscriptions service, which lists the sections
   * @param feeds - the feeds read model, which lists the reader's feeds
   */
  constructor(
    readonly subscriptions: SubscriptionsService,
    readonly feeds: FeedsReadModel,
    readonly headings: HeadingsService,
  ) {}

  /**
   * The source ids a briefing reads: `section:<id>` names one section's feeds
   * and those of the sections nested under it; anything else reads all.
   *
   * @param userId - the reader whose sections and feeds are read
   * @param sources - the reader's `briefing_sources` setting
   * @returns the source ids to read, or undefined for all of them
   */
  async run(userId: number, sources: string): Promise<number[] | undefined> {
    const m = SOURCES_FOR_PATTERN.exec(sources);
    if (!m) {
      return undefined;
    }
    const sections = await this.headings.listSections(userId);
    const ids = sectionTree.descendants(sections, Number(m[1]));
    const list = await this.feeds.listFeeds(userId);
    return list
      .filter((f) => f.section_id !== null && ids.has(f.section_id))
      .map((f) => f.source_id);
  }
}
