/**
 * @packageDocumentation
 *
 * What the rest of the app asks of listening players. A player is read, saved
 * whole and cleared for one person at a time; the service adds no rules of its
 * own, so the stored shape is exactly what the repository gives back.
 */

import type { PlayerRepository } from '@/domain/modules/player/repository';
import type { PlayerState } from '@/domain/modules/player/model';

/** The listening players of the app. */
export class PlayerService {
  constructor(readonly store: PlayerRepository) {}

  /** The person's player, or the empty one when they never listened. */
  async get(userId: number): Promise<PlayerState> {
    return this.store.get(userId);
  }

  /** Replace the person's player with this state. */
  async put(userId: number, state: PlayerState): Promise<void> {
    return this.store.put(userId, state);
  }

  /** Forget the person's player. True when there was one. */
  async clear(userId: number): Promise<boolean> {
    return this.store.clear(userId);
  }
}
