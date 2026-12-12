/**
 * @packageDocumentation
 *
 * Feed tokens: the secret addresses a feed reader uses to follow a person's
 * saves, a section, their edition or a saved search without signing in.
 *
 * @example
 * ```ts
 * const tokens = new TokensService(new TokensRepository(db));
 * const made = await tokens.add(userId, hashOfSecret, { scope: 'saves' });
 * const found = await tokens.byHash(hashOfSecret);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { FEED_FILTERS, FEED_SCOPES } from '@/domain/modules/tokens/model';
export type {
  FeedFilter,
  FeedScope,
  FeedToken,
  FeedTokenInput,
  StoryScore,
} from '@/domain/modules/tokens/model';
export type { TokensPorts } from '@/domain/modules/tokens/ports';
export { TokensRepository } from '@/domain/modules/tokens/repository';
export { TokensService } from '@/domain/modules/tokens/service';
