/**
 * @packageDocumentation
 *
 * What the rest of the app asks of feed tokens. Issuing the secret itself and
 * hashing it belong to the caller, which hands the hash in; the service keeps
 * and finds tokens and never sees the secret.
 */

import type { TokensRepository } from '@/domain/modules/tokens/repository';
import type {
  FeedFilter,
  FeedToken,
  FeedTokenInput,
  StoryScore,
} from '@/domain/modules/tokens/model';

/** The feed tokens of the app. */
export class TokensService {
  constructor(readonly store: TokensRepository) {}

  /** Keep a feed token by its hash, so a feed reader can fetch with it. */
  async add(
    userId: number,
    tokenHash: string,
    input: FeedTokenInput,
  ): Promise<FeedToken> {
    return this.store.addFeedToken(userId, tokenHash, input);
  }

  /** Revoke one of the person's tokens. True when they had it. */
  async remove(userId: number, id: number): Promise<boolean> {
    return this.store.removeFeedToken(userId, id);
  }

  /** The person's tokens, newest first. */
  async list(userId: number): Promise<FeedToken[]> {
    return this.store.listFeedTokens(userId);
  }

  /**
   * Whether a story with this score belongs in a feed with this filter. A
   * focus feed keeps only the liked stories, an unread feed keeps everything
   * not disliked, and an all feed keeps every story.
   *
   * @param filter - the feed's filter
   * @param score - how the classifiers scored the story
   * @returns true when the story belongs in the feed
   */
  keeps(filter: FeedFilter, score: StoryScore): boolean {
    if (filter === 'focus') {
      return score > 0;
    }
    if (filter === 'unread') {
      return score >= 0;
    }
    return true;
  }

  /** The token whose secret hashes to `tokenHash`, or undefined. */
  async byHash(tokenHash: string): Promise<FeedToken | undefined> {
    return this.store.feedTokenByHash(tokenHash);
  }
}
