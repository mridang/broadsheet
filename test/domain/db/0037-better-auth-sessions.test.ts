import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { compareText } from '@/domain/shared/intl';
import { APP_MIGRATIONS } from '../../helpers/db/migrations';
import { sqliteD1 } from '../../helpers/db/sqlite-d1';
import type { DatabaseSync } from 'node:sqlite';

const MIGRATION = '0037_better_auth_sessions.sql';
const BEFORE = APP_MIGRATIONS.filter(
  (file) => compareText(file, MIGRATION) < 0,
);

let raw: DatabaseSync;
let before: Record<string, number>;

/** Every table with a foreign key to `users`, and how many rows it holds. */
function countsOfPersonTables(db: DatabaseSync): Record<string, number> {
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all()
    .map((row) => String(row['name']))
    .filter((name) =>
      db
        .prepare(`PRAGMA foreign_key_list("${name}")`)
        .all()
        .some((fk) => fk['table'] === 'users'),
    );
  return Object.fromEntries(
    tables.map((name) => [
      name,
      Number(db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get()?.['n']),
    ]),
  );
}

/** The database as it was before the migration, with people, a subscription and an old OAuth client in it. */
beforeEach(async () => {
  raw = sqliteD1(...BEFORE).raw;
  const user = raw.prepare(
    'INSERT INTO users (id, google_sub, email, name, picture, session_epoch, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  user.run(
    1,
    'google-1',
    'ada@example.com',
    'Ada',
    'https://p/a',
    3,
    '2026-01-02 03:04:05',
  );
  user.run(2, 'google-2', 'bo@example.com', null, null, 0, null);
  user.run(
    3,
    '__public__',
    'public@example.com',
    'Hacker News',
    null,
    0,
    '2026-01-01 00:00:00',
  );
  raw
    .prepare(
      'INSERT INTO subscriptions (id, user_id, source_id) VALUES (1, 1, 1)',
    )
    .run();
  raw
    .prepare(
      "INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at, kind, auth_method, fetched_at, expires_at, jwks_uri, logo_uri) VALUES ('client-1', 'Old', '[\"https://c/cb\"]', '2026-03-04 05:06:07', 'dynamic', 'none', NULL, NULL, NULL, NULL)",
    )
    .run();
  raw
    .prepare(
      "INSERT INTO oauth_clients (client_id, client_name, redirect_uris, created_at, kind, auth_method, fetched_at, expires_at, jwks_uri, logo_uri) VALUES ('https://meta.example/client.json', 'Metadata app', '[\"https://m/cb\"]', '2026-03-05 00:00:00', 'cimd', 'private_key_jwt', '2026-03-05 01:00:00', '2026-03-06 01:00:00', 'https://m/jwks', 'https://m/logo.png')",
    )
    .run();
  const grant = raw.prepare(
    'INSERT INTO oauth_grants (id, user_id, client_id, scope, resource, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  grant.run(
    'g-live',
    1,
    'client-1',
    'openid broadsheet:read',
    'https://app/mcp',
    '2026-02-03 04:05:06',
    null,
  );
  grant.run(
    'g-revoked',
    1,
    'client-1',
    'openid',
    'https://app/mcp',
    '2026-02-03 04:05:06',
    '2026-02-04 00:00:00',
  );
  grant.run(
    'g-public',
    3,
    'client-1',
    'openid',
    'https://app/mcp',
    '2026-02-03 04:05:06',
    null,
  );
  grant.run(
    'g-orphan',
    1,
    'gone-client',
    'openid',
    'https://app/mcp',
    '2026-02-03 04:05:06',
    null,
  );
  raw.prepare("INSERT INTO sources (id, url) VALUES (1, 'https://f/1')").run();
  before = countsOfPersonTables(raw);
  // Foreign keys are enforced while the migration runs, as they are in D1.
  raw.exec('PRAGMA foreign_keys = ON');
  raw.exec(
    await readFile(path.join(process.cwd(), 'migrations', MIGRATION), 'utf8'),
  );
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
      {
        id: 'app-user-1',
        name: 'Ada',
        email: 'ada@example.com',
        verified: 1,
        app: 1,
      },
      {
        id: 'app-user-2',
        name: 'bo@example.com',
        email: 'bo@example.com',
        verified: 1,
        app: 2,
      },
    ]);
  });

  it('turns each Google identity into an account with the same subject', () => {
    expect(
      rows(
        'SELECT account_id AS subject, provider_id AS provider, user_id FROM account ORDER BY user_id',
      ),
    ).toEqual([
      { subject: 'google-1', provider: 'google', user_id: 'app-user-1' },
      { subject: 'google-2', provider: 'google', user_id: 'app-user-2' },
    ]);
  });

  it('leaves the public feed owner with no sign-in rows', () => {
    expect(
      rows("SELECT COUNT(*) AS n FROM account WHERE account_id = '__public__'"),
    ).toEqual([{ n: 0 }]);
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

  it('keeps every row of every table that points at a person', () => {
    expect(countsOfPersonTables(raw)).toEqual(before);
    expect(rows('SELECT id, user_id, source_id FROM subscriptions')).toEqual([
      { id: 1, user_id: 1, source_id: 1 },
    ]);
  });

  it('carries each registered client under its own client_id, with its fields', () => {
    expect(
      rows(
        'SELECT client_id, name, redirect_uris, token_endpoint_auth_method AS auth, icon, jwks_uri, client_secret FROM oauth_client ORDER BY client_id',
      ),
    ).toEqual([
      {
        client_id: 'client-1',
        name: 'Old',
        redirect_uris: '["https://c/cb"]',
        auth: 'none',
        icon: null,
        jwks_uri: null,
        client_secret: null,
      },
      {
        client_id: 'https://meta.example/client.json',
        name: 'Metadata app',
        redirect_uris: '["https://m/cb"]',
        auth: 'private_key_jwt',
        icon: 'https://m/logo.png',
        jwks_uri: 'https://m/jwks',
        client_secret: null,
      },
    ]);
  });

  it('keeps what the old server knew about a metadata client in its metadata', () => {
    const [row] = rows(
      "SELECT json_extract(metadata, '$.kind') AS kind, json_extract(metadata, '$.expires_at') AS expires FROM oauth_client WHERE client_id = 'https://meta.example/client.json'",
    );
    expect(row).toEqual({ kind: 'cimd', expires: '2026-03-06 01:00:00' });
  });

  it('carries a live approval for a carried person and client, and nothing else', () => {
    expect(
      rows(
        'SELECT id, client_id, user_id, scopes FROM oauth_consent ORDER BY id',
      ),
    ).toEqual([
      {
        id: 'g-live',
        client_id: 'client-1',
        user_id: 'app-user-1',
        scopes: 'openid broadsheet:read',
      },
    ]);
  });

  it('leaves the registrations and approvals with valid foreign keys', () => {
    expect(raw.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('links every carried client to the MCP endpoint', () => {
    expect(
      rows(
        'SELECT client_id, resource_id FROM oauth_client_resource ORDER BY client_id',
      ),
    ).toEqual([
      {
        client_id: 'client-1',
        resource_id: 'https://broadsheet.apps.mrida.ng/mcp',
      },
      {
        client_id: 'https://meta.example/client.json',
        resource_id: 'https://broadsheet.apps.mrida.ng/mcp',
      },
    ]);
  });

  it('keeps the hand-written OAuth tables, so the previous Worker still runs', () => {
    expect(
      rows(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('oauth_clients', 'oauth_grants', 'oauth_codes', 'oauth_tokens', 'oauth_assertions') ORDER BY name",
      ),
    ).toEqual([
      { name: 'oauth_assertions' },
      { name: 'oauth_clients' },
      { name: 'oauth_codes' },
      { name: 'oauth_grants' },
      { name: 'oauth_tokens' },
    ]);
  });

  it('keeps every row of the hand-written OAuth tables', () => {
    expect(
      rows(
        'SELECT (SELECT COUNT(*) FROM oauth_clients) AS clients, (SELECT COUNT(*) FROM oauth_grants) AS grants',
      ),
    ).toEqual([{ clients: 2, grants: 4 }]);
  });
});
