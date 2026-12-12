/**
 * @packageDocumentation
 *
 * What callers ask of the identity module: signed-in people and their session epoch. Each method is one thing a
 * caller wants done, answered by the module's repository, so a caller never
 * touches the tables.
 */

import type { IdentityRepository } from '@/domain/modules/identity/repository';

/** The one way into the identity module's data. It adds no rules of its own yet. */
export class IdentityService {
  /**
   * @param store - the repository that reads and writes this module's tables
   */
  constructor(readonly store: IdentityRepository) {}

  /**
   * End every session the person has, on every device, by moving to the next
   * epoch: cookies issued under the old one stop being honoured at once.
   */
  async bumpSessionEpoch(
    ...args: Parameters<IdentityRepository['bumpSessionEpoch']>
  ): ReturnType<IdentityRepository['bumpSessionEpoch']> {
    return this.store.bumpSessionEpoch(...args);
  }

  /**
   * Find the person by their Google account id, creating them the first time
   * and refreshing their email, name and picture on return. Their session
   * epoch is left alone.
   */
  async upsertUser(
    ...args: Parameters<IdentityRepository['upsertUser']>
  ): ReturnType<IdentityRepository['upsertUser']> {
    return this.store.upsertUser(...args);
  }

  /**
   * The epoch the person's sessions must carry to be honoured, or undefined
   * when the account no longer exists.
   */
  async getSessionEpoch(
    ...args: Parameters<IdentityRepository['getSessionEpoch']>
  ): ReturnType<IdentityRepository['getSessionEpoch']> {
    return this.store.getSessionEpoch(...args);
  }

  /** The signed-in person with this id, or undefined when the account no longer exists. */
  async getUser(
    ...args: Parameters<IdentityRepository['getUser']>
  ): ReturnType<IdentityRepository['getUser']> {
    return this.store.getUser(...args);
  }
}
