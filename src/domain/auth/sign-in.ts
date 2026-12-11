/**
 * @packageDocumentation
 *
 * Starting a sign-in: Better Auth answers with the provider's address, and the
 * person is sent there with the cookies that keep the round trip together.
 */

import { NextResponse } from 'next/server';

import { LANDING_PATH, SIGN_IN_FAILED_PATH } from './app';
import type { BetterAuth } from './better-auth';
import type { ReturnPathPolicy } from './guards/return-path';
import type { Origin } from '@/lib/core';

/** Starts a sign-in with a provider. */
export class SignInService {
  readonly #auth: BetterAuth;
  readonly #origins: Origin;
  readonly #returnPaths: ReturnPathPolicy;

  /**
   * Make the service.
   *
   * @param auth - the sign-in instance
   * @param origins - the app's public origin
   * @param returnPaths - which return paths are safe to land on
   */
  public constructor(
    auth: BetterAuth,
    origins: Origin,
    returnPaths: ReturnPathPolicy,
  ) {
    this.#auth = auth;
    this.#origins = origins;
    this.#returnPaths = returnPaths;
  }

  /**
   * Send the person to the provider to sign in.
   *
   * @param request - the request that asked to sign in
   * @param provider - the provider to sign in with
   * @param landing - where to land afterwards, unless `returnTo` says otherwise
   * @returns the redirect
   */
  public async start(
    request: Request,
    provider: 'google',
    landing = LANDING_PATH,
  ): Promise<NextResponse> {
    const origin = this.#origins.of(request);
    const params = new URL(request.url).searchParams;
    try {
      const answer = await this.#auth.instance.api.signInSocial({
        body: {
          provider,
          callbackURL:
            this.#returnPaths.sanitise(params.get('returnTo')) ?? landing,
          errorCallbackURL: SIGN_IN_FAILED_PATH,
        },
        headers: request.headers,
        asResponse: true,
      });
      const answered: unknown = await answer.json();
      const url =
        typeof answered === 'object' && answered !== null && 'url' in answered
          ? answered.url
          : undefined;
      if (typeof url !== 'string') {
        return NextResponse.redirect(`${origin}${SIGN_IN_FAILED_PATH}`);
      }
      return NextResponse.redirect(url, {
        headers: this.#auth.cookiesOf(answer),
      });
    } catch {
      return NextResponse.redirect(`${origin}${SIGN_IN_FAILED_PATH}`);
    }
  }
}
