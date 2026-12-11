import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { DatabaseSync } from 'node:sqlite';

const MIGRATION = '0037_better_auth_sessions.sql';
const BEFORE = APP_MIGRATIONS.filter((file) => file < MIGRATION);

let raw: DatabaseSync;

/** The database as it was before the migration, with people, a subscription and an old OAuth client in it. */
beforeEach(async () => {
  raw = sqliteD1(...BEFORE).raw;
  const user = raw.prepare(
    'INSERT INTO users (id, google_sub, email, name, picture, session_epoch, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  user.run(1, 'google-1', 'ada@example.com', 'Ada', 'https://p/a', 3, '2026-01-02 03:04:05');
  user.run(2, 'google-2', 'bo@example.com', null, null, 0, null);
  user.run(3, '__public__', 'public@example.com', 'Hacker News', null, 0, '2026-01-01 00:00:00');
  raw
    .prepare("INSERT INTO subscriptions (id, user_id, source_id) VALUES (1, 1, 1)")
    .run();
  raw
    .prepare(
      "INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at) VALUES ('client-1', 'Old', '[]', 'then')",
    )
    .run();
  raw.prepare("INSERT INTO sources (id, url) VALUES (1, 'https://f/1')").run();
  raw.exec(await readFile(path.join(process.cwd(), 'migrations', MIGRATION), 'utf8'));
});

/** Rows of a query as plain objects. */
const rows = (sql: string) => raw.prepare(sql).all();

describe('0037_better_auth_sessions.sql', () => {
  it('keeps every person, their id and their email as they were', () => {
    expect(rows('SELECT id, email FROM users ORDER BY id')).toEqual([
      { id: 1, email: 'ada@example.com' },
      { id: 2, email: 'bo@example.com' },
      { id: 3, email: 'public@example.com' },
    ]);
  });

  it('gives each person a Better Auth user linked back to their app row', () => {
    expect(
      rows(
        'SELECT id, name, email, email_verified AS verified, app_user_id AS app FROM user ORDER BY app_user_id',
      ),
    ).toEqual([
      { id: 'app-user-1', name: 'Ada', email: 'ada@example.com', verified: 1, app: 1 },
      { id: 'app-user-2', name: 'bo@example.com', email: 'bo@example.com', verified: 1, app: 2 },
    ]);
  });

  it('turns each Google identity into an account with the same subject', () => {
    expect(
      rows(
        "SELECT account_id AS subject, provider_id AS provider, user_id FROM account ORDER BY user_id",
      ),
    ).toEqual([
      { subject: 'google-1', provider: 'google', user_id: 'app-user-1' },
      { subject: 'google-2', provider: 'google', user_id: 'app-user-2' },
    ]);
  });

  it('leaves the public feed owner with no sign-in rows', () => {
    expect(rows("SELECT COUNT(*) AS n FROM account WHERE account_id = '__public__'")).toEqual([
      { n: 0 },
    ]);
  });

  it('keeps existing foreign keys resolving', () => {
    expect(raw.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    expect(
      rows(
        'SELECT subscriptions.id FROM subscriptions JOIN users ON users.id = subscriptions.user_id',
      ),
    ).toEqual([{ id: 1 }]);
  });

  it('accepts a session for a linked user', () => {
    raw
      .prepare(
        "INSERT INTO session (id, expires_at, token, created_at, updated_at, user_id) VALUES ('s1', 1, 't1', 1, 1, 'app-user-1')",
      )
      .run();
    expect(rows('SELECT COUNT(*) AS n FROM session')).toEqual([{ n: 1 }]);
  });

  it('drops the hand-written OAuth tables', () => {
    expect(
      rows(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'oauth_clients'",
      ),
    ).toEqual([]);
    expect(
      rows("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'oauth_client'"),
    ).toEqual([{ name: 'oauth_client' }]);
  });
});
