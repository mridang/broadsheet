/**
 * @packageDocumentation
 *
 * Sign-in and sessions for the rest of the app: one place to ask who is
 * signed in, to start a sign-in, and to end a person's sessions.
 */

import { eq } from 'drizzle-orm';

import { ClientMetadataClient } from './client-metadata';
import { BetterAuth } from './better-auth';
import { ReturnPathPolicy } from './guards/return-path';
import { SessionService } from './session';
import { SignInService } from './sign-in';
import { UserRepository } from './repository';
import { session as sessionTable, user as authUser } from './schema';
import type { Auth, AuthConfig } from './better-auth';
import type { Signed } from './session';
import type { User } from './repository';
import type { Database } from '@/domain/db/client';
import type { Origin } from '@/lib/core';
import type { NextResponse } from 'next/server';

/** What the auth service is built from. */
export interface AuthDependencies {
  readonly db: Database;
  readonly config: Readonly<AuthConfig>;
  readonly origins: Origin;
  readonly fetcher: typeof fetch;
}

/** Signs people in, reads their sessions and ends them. */
export class AuthService {
  public readonly users: UserRepository;
  readonly #better: BetterAuth;
  readonly #sessions: SessionService;
  readonly #signIn: SignInService;
  readonly #db: Database;

  /**
   * Make the service.
   *
   * @param deps - what it is built from
   */
  public constructor(deps: AuthDependencies) {
    this.#db = deps.db;
    this.users = new UserRepository(deps.db);
    this.#better = new BetterAuth(
      deps.db,
      deps.config,
      new ClientMetadataClient(deps.fetcher),
    );
    this.#sessions = new SessionService(this.#better, this.users);
    this.#signIn = new SignInService(
      this.#better,
      deps.origins,
      new ReturnPathPolicy(),
    );
  }

  /** The Better Auth instance: its handler, its API and its OAuth server. */
  public get instance(): Auth {
    return this.#better.instance;
  }

  /**
   * The cookies of a Better Auth answer, to put on the route's response.
   *
   * @param source - the library's response
   * @returns headers holding only the cookies
   */
  public cookiesOf(source: Response): Headers {
    return this.#better.cookiesOf(source);
  }

  /**
   * Who a request's session belongs to.
   *
   * @param headers - the request's headers
   * @param live - whether the session must still be live
   * @returns the person, or null
   */
  public async signedIn(
    headers: Headers,
    live = false,
  ): Promise<Signed | null> {
    return this.#sessions.signedIn(headers, live);
  }

  /**
   * The signed-in person's row.
   *
   * @param headers - the request's headers
   * @returns the row, or null
   */
  public async currentUser(headers: Headers): Promise<User | null> {
    return this.#sessions.currentUser(headers);
  }

  /**
   * The signed-in person's id.
   *
   * @param headers - the request's headers
   * @returns the id, or null
   */
  public async sessionUid(headers: Headers): Promise<number | null> {
    return this.#sessions.sessionUid(headers);
  }

  /**
   * The signed-in person's id, with the session checked against the database.
   *
   * @param headers - the request's headers
   * @returns the id, or null
   */
  public async liveSessionUid(headers: Headers): Promise<number | null> {
    return this.#sessions.liveSessionUid(headers);
  }

  /**
   * The app's person for a sign-in user, linking them on first sight.
   *
   * @param authUserId - the sign-in user's id
   * @returns the row, or undefined when the sign-in user is gone
   */
  public async appUserOf(authUserId: string): Promise<User | undefined> {
    const [found] = await this.#db
      .select({
        email: authUser.email,
        name: authUser.name,
        image: authUser.image,
      })
      .from(authUser)
      .where(eq(authUser.id, authUserId))
      .limit(1);
    return found ? this.users.linkedUserFor(authUserId, found) : undefined;
  }

  /**
   * Start signing in with a provider.
   *
   * @param request - the request that asked
   * @param provider - the provider
   * @param landing - where to land afterwards
   * @returns the redirect
   */
  public async startSignIn(
    request: Request,
    provider: 'google',
    landing?: string,
  ): Promise<NextResponse> {
    return this.#signIn.start(request, provider, landing);
  }

  /**
   * End every session a person has, on every device. Replaces bumping the
   * session epoch: their sessions are deleted, so no cookie works again.
   *
   * @param uid - the app's user id
   */
  public async endAllSessions(uid: number): Promise<void> {
    const linked = await this.#db
      .select({ id: authUser.id })
      .from(authUser)
      .where(eq(authUser.appUserId, uid));
    for (const row of linked) {
      await this.#db
        .delete(sessionTable)
        .where(eq(sessionTable.userId, row.id));
    }
  }
}
