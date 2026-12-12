/**
 * @packageDocumentation
 *
 * Read model: the reads that the outbound feeds and the notifications need across
 * modules. `editionStories` joins the subscriptions, sections and articles, which
 * no single module owns, so it is kept here unchanged, as `AGENTS.md` lists for
 * the feeds reads. `bodies` reads the articles table alone; it sits here with the
 * feed that calls it until the articles module takes it.
 */

import { and, desc, eq, inArray, or } from 'drizzle-orm';
import {
  articles,
  sections,
  subscriptionSections,
  subscriptions,
} from '@/domain/db/schema';
import { notMuted } from '@/domain/shared/muted';
import { SectionTree } from '@/domain/modules/subscriptions';
import { summaryColumns } from '@/domain/modules/articles';
import type { ArticleSummary } from '@/domain/modules/articles';
import type { Database } from '@/domain/db/client';

const sectionTree = new SectionTree();

/** The most stories one feed or one edition lists. */
const FEED_LIMIT = 100;

/** Reads that span the modules the outbound feeds and notifications use. */
export class OutboundReadModel {
  constructor(readonly db: Database) {}

  /**
   * The stories of the person's newest edition from the feeds they have not
   * muted, only those filed under `sectionId` when given; best first.
   */
  async editionStories(
    userId: number,
    sectionId?: number,
  ): Promise<ArticleSummary[]> {
    const ids =
      sectionId === undefined
        ? undefined
        : [
            ...sectionTree.descendants(
              await this.db
                .select()
                .from(sections)
                .where(eq(sections.user_id, userId)),
              sectionId,
            ),
          ];
    const followed = and(
      eq(subscriptions.user_id, userId),
      notMuted,
      ids === undefined
        ? undefined
        : or(
            inArray(subscriptions.section_id, ids),
            inArray(
              subscriptions.id,
              this.db
                .select({ id: subscriptionSections.subscription_id })
                .from(subscriptionSections)
                .where(inArray(subscriptionSections.section_id, ids)),
            ),
          ),
    );
    const [newest] = await this.db
      .select({ edition: articles.edition })
      .from(articles)
      .innerJoin(subscriptions, eq(articles.source_id, subscriptions.source_id))
      .where(followed)
      .orderBy(desc(articles.edition))
      .limit(1);
    if (!newest?.edition) {
      return [];
    }
    return this.db
      .select(summaryColumns)
      .from(articles)
      .innerJoin(subscriptions, eq(articles.source_id, subscriptions.source_id))
      .where(and(followed, eq(articles.edition, newest.edition)))
      .orderBy(desc(articles.points), desc(articles.id))
      .limit(FEED_LIMIT);
  }

  /** The kept text of these stories, by id (stories with none are left out). */
  async bodies(ids: readonly number[]): Promise<Map<number, string>> {
    const chunks = await Promise.all(
      Array.from({ length: Math.ceil(ids.length / 90) }, async (_, chunk) =>
        this.db
          .select({ id: articles.id, body: articles.body_text })
          .from(articles)
          .where(inArray(articles.id, ids.slice(chunk * 90, chunk * 90 + 90))),
      ),
    );
    const rows = chunks.flat();
    return new Map(
      rows.flatMap((r) => (r.body ? [[r.id, r.body] as const] : [])),
    );
  }
}
