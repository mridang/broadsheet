/**
 * @packageDocumentation
 *
 * Clearing away what sign-in no longer needs: expired sessions and tokens,
 * and connections nobody has used for half a year. A connection is an approval
 * (`oauth_consent`); removing it ends that connection, as the old purge did.
 */

import { and, eq, exists, gt, lt, not } from 'drizzle-orm';

import {
  oauthAccessToken,
  oauthClientAssertion,
  oauthConsent,
  oauthRefreshToken,
  session,
  verification,
} from './schema';
import type { Database } from '@/domain/db/client';

/** How long an approval may go unused before it ends: half a year, in milliseconds. */
const IDLE_CONNECTION_MS = 183 * 24 * 60 * 60 * 1000;

/**
 * Delete what has run out by `now`, and the connections that have gone idle.
 *
 * @param db - the database
 * @param now - the time now, in Unix seconds
 */
export async function purgeAuthData(
  db: Database,
  now: number = Math.floor(Date.now() / 1000),
): Promise<void> {
  const at = new Date(now * 1000);
  const idleBefore = new Date(now * 1000 - IDLE_CONNECTION_MS);
  await db.batch([
    db.delete(session).where(lt(session.expiresAt, at)),
    db.delete(verification).where(lt(verification.expiresAt, at)),
    db.delete(oauthAccessToken).where(lt(oauthAccessToken.expiresAt, at)),
    db.delete(oauthRefreshToken).where(lt(oauthRefreshToken.expiresAt, at)),
    db.delete(oauthClientAssertion).where(lt(oauthClientAssertion.expiresAt, at)),
    db
      .delete(oauthConsent)
      .where(
        and(
          lt(oauthConsent.updatedAt, idleBefore),
          not(
            exists(
              db
                .select({ id: oauthRefreshToken.id })
                .from(oauthRefreshToken)
                .where(
                  and(
                    eq(oauthRefreshToken.clientId, oauthConsent.clientId),
                    eq(oauthRefreshToken.userId, oauthConsent.userId),
                    gt(oauthRefreshToken.expiresAt, at),
                  ),
                ),
            ),
          ),
        ),
      ),
  ]);
}
