/**
 * @packageDocumentation
 *
 * What the identity module knows about a person: the signed-in account as it is
 * stored, and the profile a Google sign-in brings. Both are the module's own
 * vocabulary, so the auth routes and the rest of the app import them from here.
 */

import type { users } from '@/domain/db/schema';

/** A signed-in person, as the users table stores them. */
export type User = typeof users.$inferSelect;

/**
 * What is known about a person from their Google account. `sub` is the key the
 * account is found by, so it must be the same on every sign-in.
 */
export interface Profile {
  /** Google's stable id for the account. */
  readonly sub: string;
  /** The address on the account. */
  readonly email: string;
  /** The display name, when Google gives one. */
  readonly name?: string;
  /** The avatar address, when Google gives one. */
  readonly picture?: string;
}
