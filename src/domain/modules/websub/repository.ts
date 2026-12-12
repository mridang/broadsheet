/**
 * @packageDocumentation
 *
 * Data access for WebSub subscriptions: the hub, topic, secret and lease that
 * a source keeps on its own row. It reads and writes the `websub_*` columns of
 * the `sources` table and nothing else.
 */

import { eq } from 'drizzle-orm';

import { sources } from '@/domain/db/schema';
import type { WebsubSubscription } from '@/domain/modules/websub/model';
import type { Database } from '@/domain/db/client';
import type { Source } from '@/domain/shared/shapes';

/** A lease's end as the SQLite UTC datetime the column keeps. */
function sqliteTime(at: number): string {
  return new Date(at).toISOString().slice(0, 19).replace('T', ' ');
}

/** Reads and writes the WebSub subscription columns of the sources. */
export class WebsubRepository {
  constructor(readonly db: Database) {}

  /** The source's row when it exists, with the topic it follows at its hub. */
  async findSource(
    sourceId: number,
  ): Promise<Pick<Source, 'websub_topic'> | undefined> {
    return this.db.query.sources.findFirst({
      where: eq(sources.id, sourceId),
    });
  }

  /** Keep the hub, topic and secret a subscription was asked with. */
  async saveSubscription(
    sourceId: number,
    subscription: WebsubSubscription,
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

  /** Keep when a verified subscription's lease runs out, given in milliseconds. */
  async saveExpiry(sourceId: number, expiresAt: number): Promise<void> {
    await this.db
      .update(sources)
      .set({ websub_expires_at: sqliteTime(expiresAt) })
      .where(eq(sources.id, sourceId));
  }

  /** Forget a source's subscription at its hub: the hub, topic, secret and lease. */
  async forget(sourceId: number): Promise<void> {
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
