/**
 * @packageDocumentation
 *
 * The identity module's service: what callers ask of it.
 */

import type { IdentityRepository } from '@/domain/modules/identity/repository';

/** The identity module. */
export class IdentityService {
  constructor(readonly store: IdentityRepository) {}

  async bumpSessionEpoch(
    ...args: Parameters<IdentityRepository['bumpSessionEpoch']>
  ): ReturnType<IdentityRepository['bumpSessionEpoch']> {
    return this.store.bumpSessionEpoch(...args);
  }

  async upsertUser(
    ...args: Parameters<IdentityRepository['upsertUser']>
  ): ReturnType<IdentityRepository['upsertUser']> {
    return this.store.upsertUser(...args);
  }

  async getSessionEpoch(
    ...args: Parameters<IdentityRepository['getSessionEpoch']>
  ): ReturnType<IdentityRepository['getSessionEpoch']> {
    return this.store.getSessionEpoch(...args);
  }

  async getUser(
    ...args: Parameters<IdentityRepository['getUser']>
  ): ReturnType<IdentityRepository['getUser']> {
    return this.store.getUser(...args);
  }
}
