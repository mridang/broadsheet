/**
 * @packageDocumentation
 *
 * The sources module's data access: the queries that read and write only its own
 * tables.
 */

import { eq, sql } from 'drizzle-orm';
import { fetchHistory, sources } from '@/domain/db/schema';
import {
  FETCH_HISTORY_LIMIT,
  MAX_BACKOFF_MINUTES,
} from '@/domain/modules/sources/model';
import type { Database } from '@/domain/db/client';
import type {
  FeedHeaderElement,
  FetchOutcome,
  Source,
  SourceDetails,
} from '@/domain/modules/sources/model';

/** Reads and writes the tables of the sources module. */
export class SourcesRepository {
  constructor(readonly db: Database) {}

  /**
   * Store what a feed says about itself. Its own title replaces none, but never
   * a title someone else gave the source.
   */
  async recordDetails(
    sourceId: number,
    details: SourceDetails,
    header: readonly FeedHeaderElement[],
  ): Promise<void> {
    await this.db
      .update(sources)
      .set({
        title: details.title
          ? sql`coalesce(${sources.title}, ${details.title})`
          : sources.title,
        icon: details.icon || null,
        format: details.format ?? null,
        site_url: details.site_url || null,
        description: details.description || null,
        language: details.language || null,
        feed_updated_at: details.updated_at || null,
        update_minutes: details.update_minutes ?? null,
        header: JSON.stringify(header),
      })
      .where(eq(sources.id, sourceId));
  }

  /**
   * Note how a fetch of a source went: a success clears the error and the
   * failure count, a failure records why and counts it.
   */
  async recordFetch(
    sourceId: number,
    outcome: string | FetchOutcome = {},
  ): Promise<void> {
    const { error, retryAfter, etag, lastModified, durationMs, nextFetch } =
      typeof outcome === 'string' ? { error: outcome } : outcome;
    const wait = sql`max(min(${sources.fail_count} * 1440, ${MAX_BACKOFF_MINUTES}), ${retryAfter ?? 0})`;
    await this.db
      .update(sources)
      .set(
        error
          ? {
              last_error: error,
              fail_count: sql`${sources.fail_count} + 1`,
              next_fetch_at: sql`datetime('now', '+' || ${wait} || ' minutes')`,
            }
          : {
              last_fetched_at: sql`(datetime('now'))`,
              last_error: null,
              fail_count: 0,
              next_fetch_at:
                nextFetch === undefined
                  ? null
                  : sql`datetime('now', '+' || ${nextFetch} || ' minutes')`,
              ...(etag === undefined ? {} : { etag }),
              ...(lastModified === undefined
                ? {}
                : { last_modified: lastModified }),
            },
      )
      .where(eq(sources.id, sourceId));
    const history = this.db.insert(fetchHistory).values({
      source_id: sourceId,
      ok: error ? 0 : 1,
      message: error ?? null,
      duration_ms: durationMs ?? null,
    });
    await history;
    await this.db.run(
      sql`DELETE FROM fetch_history WHERE source_id = ${sourceId} AND id < (SELECT id FROM fetch_history WHERE source_id = ${sourceId} ORDER BY id DESC LIMIT 1 OFFSET ${FETCH_HISTORY_LIMIT - 1})`,
    );
  }

  /** Forget a source's failures so the next fetch starts clean. */
  async clearFailures(sourceId: number): Promise<void> {
    await this.db
      .update(sources)
      .set({ last_error: null, fail_count: 0 })
      .where(eq(sources.id, sourceId));
  }

  /** A source by its id. */
  async sourceById(sourceId: number): Promise<Source | undefined> {
    return this.db.query.sources.findFirst({
      where: eq(sources.id, sourceId),
    });
  }

  /** The source's row when it exists, with the topic it follows at its hub. */
  async websubSource(
    sourceId: number,
  ): Promise<Pick<Source, 'websub_topic'> | undefined> {
    return this.sourceById(sourceId);
  }

  /** Keep the hub, topic and secret a WebSub subscription was asked with. */
  async saveWebsubSubscription(
    sourceId: number,
    subscription: {
      readonly hub: string;
      readonly topic: string;
      readonly secret: string;
    },
  ): Promise<void> {
    await this.db
      .update(sources)
      .set({
        websub_hub: subscription.hub,
        websub_topic: subscription.topic,
        websub_secret: subscription.secret,
      })
      .where(eq(sources.id, sourceId));
  }

  /** Keep when a verified WebSub lease runs out, as the SQLite UTC datetime the column keeps. */
  async saveWebsubExpiry(sourceId: number, expiresAt: number): Promise<void> {
    await this.db
      .update(sources)
      .set({
        websub_expires_at: new Date(expiresAt)
          .toISOString()
          .slice(0, 19)
          .replace('T', ' '),
      })
      .where(eq(sources.id, sourceId));
  }

  /** Forget a source's WebSub subscription: the hub, topic, secret and lease. */
  async forgetWebsub(sourceId: number): Promise<void> {
    await this.db
      .update(sources)
      .set({
        websub_hub: null,
        websub_topic: null,
        websub_secret: null,
        websub_expires_at: null,
      })
      .where(eq(sources.id, sourceId));
  }
}
