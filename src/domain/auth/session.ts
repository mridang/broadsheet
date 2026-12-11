/**
 * @packageDocumentation
 *
 * Who a request's session belongs to: the sign-in session Better Auth checks,
 * mapped to the app's own person.
 */

import type { BetterAuth } from './better-auth';
import type { User, UserRepository } from './repository';

/** A signed-in request: the app's person and the sign-in user behind it. */
export interface Signed {
  readonly uid: number;
  readonly authUserId: string;
}

/** Reads the session a request carries. */
export class SessionService {
  readonly #auth: BetterAuth;
  readonly #users: UserRepository;

  /**
   * Make the service.
   *
   * @param auth - the sign-in instance
   * @param users - the app's people
   */
  public constructor(auth: BetterAuth, users: UserRepository) {
    this.#auth = auth;
    this.#users = users;
  }

  /**
   * The person a request's session is for. `live` asks Better Auth to check
   * the session against the database rather than its cookie cache, so a session
   * ended elsewhere is refused at once.
   *
   * @param headers - the request's headers
   * @param live - whether to skip the cookie cache
   * @returns the person, or null when there is no live session
   */
  public async signedIn(
    headers: Headers,
    live = false,
  ): Promise<Signed | null> {
    const found = await this.#auth.instance.api.getSession({
      headers,
      query: { disableCookieCache: live },
    });
    if (!found) {
      return null;
    }
    const row = await this.#users.linkedUserFor(found.user.id, {
      email: found.user.email,
      name: found.user.name,
      image: found.user.image,
    });
    return row ? { uid: row.id, authUserId: found.user.id } : null;
  }

  /**
   * The signed-in person's row, or null when not signed in.
   *
   * @param headers - the request's headers
   * @returns the row
   */
  public async currentUser(headers: Headers): Promise<User | null> {
    const found = await this.signedIn(headers, true);
    if (!found) {
      return null;
    }
    return (await this.#users.getUserById(found.uid)) ?? null;
  }

  /**
   * The signed-in person's id, without a database read of the person.
   *
   * @param headers - the request's headers
   * @returns the id, or null
   */
  public async sessionUid(headers: Headers): Promise<number | null> {
    const signed = await this.signedIn(headers);
    return signed?.uid ?? null;
  }

  /**
   * Like {@link sessionUid}, but the session must still be live.
   *
   * @param headers - the request's headers
   * @returns the id, or null
   */
  public async liveSessionUid(headers: Headers): Promise<number | null> {
    const signed = await this.signedIn(headers, true);
    return signed?.uid ?? null;
  }
}
