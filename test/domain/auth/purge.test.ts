import { beforeEach, describe, expect, it } from '@jest/globals';

import { purgeAuthData } from '@/domain/auth/purge';
import {
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
  session,
  user,
} from '@/domain/auth/schema';
import { createDatabase } from '@/domain/db/client';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { Database } from '@/domain/db/client';

const NOW = Date.parse('2026-11-08T13:35:00Z') / 1000;
const ms = (seconds: number) => new Date(seconds * 1000);
const YEAR_AGO = ms(NOW - 365 * 24 * 60 * 60);
const DAY_AGO = ms(NOW - 24 * 60 * 60);
const DAY_AHEAD = ms(NOW + 24 * 60 * 60);

let db: Database;

beforeEach(async () => {
  const made = sqliteD1(...APP_MIGRATIONS);
  db = createDatabase(made.d1);
  await db
    .insert(user)
    .values({
      id: 'app-user-1',
      name: 'Ada',
      email: 'ada@example.com',
      emailVerified: true,
      createdAt: YEAR_AGO,
      updatedAt: YEAR_AGO,
      appUserId: 1,
    })
    .run();
  for (const clientId of ['client-1', 'client-2']) {
    await db
      .insert(oauthClient)
      .values({
        id: clientId,
        clientId,
        redirectUris: '[]',
        createdAt: YEAR_AGO,
        updatedAt: YEAR_AGO,
      })
      .run();
  }
  await db
    .insert(session)
    .values([
      {
        id: 'expired',
        token: 't-old',
        userId: 'app-user-1',
        expiresAt: DAY_AGO,
        createdAt: YEAR_AGO,
        updatedAt: YEAR_AGO,
      },
      {
        id: 'live',
        token: 't-live',
        userId: 'app-user-1',
        expiresAt: DAY_AHEAD,
        createdAt: YEAR_AGO,
        updatedAt: YEAR_AGO,
      },
    ])
    .run();
  await db
    .insert(oauthConsent)
    .values([
      {
        id: 'idle',
        clientId: 'client-2',
        userId: 'app-user-1',
        scopes: 'openid',
        createdAt: YEAR_AGO,
        updatedAt: YEAR_AGO,
      },
      {
        id: 'held',
        clientId: 'client-1',
        userId: 'app-user-1',
        scopes: 'openid',
        createdAt: YEAR_AGO,
        updatedAt: YEAR_AGO,
      },
      {
        id: 'recent',
        clientId: 'client-2',
        userId: 'app-user-1',
        scopes: 'openid',
        createdAt: DAY_AGO,
        updatedAt: DAY_AGO,
      },
    ])
    .run();
  await db
    .insert(oauthRefreshToken)
    .values({
      id: 'rt-live',
      token: 'rt-live-value',
      clientId: 'client-1',
      userId: 'app-user-1',
      scopes: 'openid',
      expiresAt: DAY_AHEAD,
      createdAt: YEAR_AGO,
    })
    .run();
});

describe('purgeAuthData', () => {
  it('deletes sessions that have run out and keeps live ones', async () => {
    await purgeAuthData(db, NOW);
    const rows = await db.select({ id: session.id }).from(session);
    const ids = rows.map((row) => row.id);
    expect(ids).toEqual(['live']);
  });

  it('ends an approval unused for half a year with no live refresh token', async () => {
    await purgeAuthData(db, NOW);
    const rows = await db.select({ id: oauthConsent.id }).from(oauthConsent);
    const ids = rows.map((row) => row.id);
    expect(ids).toEqual(expect.arrayContaining(['held', 'recent']));
    expect(ids).not.toContain('idle');
  });

  it('keeps an old approval while its client still holds a live refresh token', async () => {
    await purgeAuthData(db, NOW);
    const rows = await db.select({ id: oauthConsent.id }).from(oauthConsent);
    const ids = rows.map((row) => row.id);
    expect(ids).toContain('held');
  });

  it('leaves the signed-in person and the client in place', async () => {
    await purgeAuthData(db, NOW);
    expect(await db.select({ id: user.id }).from(user)).toHaveLength(1);
    expect(
      await db.select({ id: oauthClient.id }).from(oauthClient),
    ).toHaveLength(2);
  });
});
