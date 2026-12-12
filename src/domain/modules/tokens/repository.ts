/**
 * @packageDocumentation
 *
 * The `feed_tokens` table: keeping a token by its hash, revoking it, listing a
 * person's tokens and finding one by the hash a feed reader sends. It reads and
 * writes that table only.
 */

import { and, desc, eq } from 'drizzle-orm';
import { feedTokens } from '@/domain/db/schema';
import { FEED_FILTERS, FEED_SCOPES } from '@/domain/modules/tokens/model';
import type { Database } from '@/domain/db/client';
import type { FeedToken, FeedTokenInput } from '@/domain/modules/tokens/model';

/** A stored token row as a {@link FeedToken}, with unknown values made safe. */
function tokenOf(row: typeof feedTokens.$inferSelect): FeedToken {
  return {
    ...row,
    scope: FEED_SCOPES.find((scope) => scope === row.scope) ?? 'saves',
    filter: FEED_FILTERS.find((filter) => filter === row.filter) ?? 'all',
  };
}

/** Reads and writes the feed tokens of the people who use the paper. */
export class TokensRepository {
  constructor(readonly db: Database) {}

  /** Keep a feed token by its hash. */
  async addFeedToken(
    userId: number,
    tokenHash: string,
    input: FeedTokenInput,
  ): Promise<FeedToken> {
    const [row] = await this.db
      .insert(feedTokens)
      .values({
        user_id: userId,
        token_hash: tokenHash,
        scope: input.scope,
        tag: input.tag ?? null,
        section_id: input.section_id ?? null,
        search_id: input.search_id ?? null,
        filter: input.filter ?? 'all',
      })
      .returning();
    return tokenOf(row!);
  }

  /** Revoke one of the person's feed tokens. True when they had it. */
  async removeFeedToken(userId: number, id: number): Promise<boolean> {
    const removed = await this.db
      .delete(feedTokens)
      .where(and(eq(feedTokens.id, id), eq(feedTokens.user_id, userId)))
      .returning({ id: feedTokens.id });
    return removed.length > 0;
  }

  /** The person's feed tokens, newest first. */
  async listFeedTokens(userId: number): Promise<FeedToken[]> {
    const rows = await this.db
      .select()
      .from(feedTokens)
      .where(eq(feedTokens.user_id, userId))
      .orderBy(desc(feedTokens.id));
    return rows.map((row) => tokenOf(row));
  }

  /** The token with this hash, or undefined. */
  async feedTokenByHash(tokenHash: string): Promise<FeedToken | undefined> {
    const [row] = await this.db
      .select()
      .from(feedTokens)
      .where(eq(feedTokens.token_hash, tokenHash))
      .limit(1);
    return row ? tokenOf(row) : undefined;
  }
}
