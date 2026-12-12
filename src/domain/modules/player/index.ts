/**
 * @packageDocumentation
 *
 * Listening players: for each person, how fast the voice reads, the story being
 * read and how far into it they are, and the stories queued next and already
 * heard. A person who never listened gets the empty player.
 *
 * @example
 * ```ts
 * const player = new PlayerService(new PlayerRepository(db));
 * await player.put(userId, {
 *   rate: 1.25,
 *   current: { article_id: 3, position: 40 },
 *   queue: [4, 5],
 *   history: [2, 1],
 * });
 * const state = await player.get(userId);
 * ```
 *
 * Ports: none. Every query this module runs reads and writes its own tables, and
 * it calls no other module, so `ports.ts` declares no interface.
 */

export { EMPTY_PLAYER } from '@/domain/modules/player/model';
export type { PlayerState } from '@/domain/modules/player/model';
export type { PlayerPorts } from '@/domain/modules/player/ports';
export { PlayerRepository } from '@/domain/modules/player/repository';
export { PlayerService } from '@/domain/modules/player/service';
