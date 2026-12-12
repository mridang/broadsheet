/**
 * @packageDocumentation
 *
 * The app's own people: its `users` rows, linked to the sign-in users Better
 * Auth keeps. A person's row is made the first time they are seen signed in,
 * from the Google account they signed in with, and keeps the id it had before.
 */

import { and, eq } from 'drizzle-orm';

import { users } from '@/domain/db/schema';
import { account, user } from './schema';
import type { Database } from '@/domain/db/client';

/** One of the app's people, as the `users` table holds them. */
export type User = typeof users.$inferSelect;

/** The sign-in profile a person's app row is made from. */
export interface SignInProfile {
  readonly email: string;
  readonly name: string;
  readonly image?: string | null;
}

/** Gives a person who has just been made their starting feeds. */
export interface NewUserSeeds {
  /**
   * Give the person their starting feeds.
   *
   * @param userId - the person's app id
   */
  run(userId: number): Promise<void>;
}

/** The app's people, and the link from each sign-in user to their row. */
export class UserRepository {
  readonly #db: Database;
  readonly #seeds: NewUserSeeds;

  /**
   * Make the repository.
   *
   * @param db - the database
   * @param seeds - gives a person their starting feeds when their row is made
   */
  public constructor(db: Database, seeds: NewUserSeeds) {
    this.#db = db;
    this.#seeds = seeds;
  }

  /**
   * The person with this id, or undefined when there is none.
   *
   * @param id - the app's user id
   * @returns the row
   */
  public async getUserById(id: number): Promise<User | undefined> {
    const [row] = await this.#db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    return row;
  }

  /**
   * The app's row for a sign-in user, made on first sight. A sign-in user that
   * has no row yet gets the one for its Google account, keyed by that account's
   * subject, so signing in again finds the same person.
   *
   * @param authUserId - the sign-in user's id
   * @param profile - the sign-in user's profile
   * @returns the app's row, or undefined when the linked row is gone
   */
  public async linkedUserFor(
    authUserId: string,
    profile: Readonly<SignInProfile>,
  ): Promise<User | undefined> {
    const [linked] = await this.#db
      .select({ appUserId: user.appUserId })
      .from(user)
      .where(eq(user.id, authUserId))
      .limit(1);
    if (typeof linked?.appUserId === 'number') {
      return this.getUserById(linked.appUserId);
    }
    const [link] = await this.#db
      .select({ subject: account.accountId })
      .from(account)
      .where(
        and(eq(account.userId, authUserId), eq(account.providerId, 'google')),
      )
      .limit(1);
    if (!link) {
      throw new Error('The signed-in person has no Google account');
    }
    const { row, created } = await this.#claim(link.subject, profile);
    await this.#db
      .update(user)
      .set({ appUserId: row.id })
      .where(eq(user.id, authUserId));
    if (created) {
      await this.#seeds.run(row.id);
    }
    return row;
  }

  async #claim(
    subject: string,
    profile: Readonly<SignInProfile>,
  ): Promise<{ row: User; created: boolean }> {
    const [existing] = await this.#db
      .select()
      .from(users)
      .where(eq(users.google_sub, subject))
      .limit(1);
    if (existing) {
      return { row: existing, created: false };
    }
    const at = new Date().toISOString();
    const [row] = await this.#db
      .insert(users)
      .values({
        google_sub: subject,
        email: profile.email,
        name: profile.name,
        picture: profile.image ?? null,
        created_at: at,
      })
      .returning();
    if (!row) {
      throw new Error('Saving the user returned no row');
    }
    return { row, created: true };
  }
}
