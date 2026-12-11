-- Better Auth owns sign-in, sessions and the OAuth server for the MCP endpoint,
-- as in plumbline's 0022. `users` keeps every row, id and Google identity it
-- had; each person gets a Better Auth `user` (linked back by `app_user_id`) and
-- a Google `account` whose `account_id` is their `google_sub`, so signing in
-- again finds the same person. The public feed owner (`__public__`) is not a
-- person and gets neither row.
--
-- The assistants' registrations and approvals are carried over: each client
-- moves to `oauth_client` under its own client_id, and each live grant becomes
-- an `oauth_consent` row, so nobody approves an assistant again. Revoked grants
-- are not carried. Access tokens, refresh tokens, authorization codes and
-- client assertions are not carried: those are short-lived, and an assistant
-- that holds one signs in again to get a new one.
--
-- The hand-written OAuth tables (`oauth_clients`, `oauth_grants`, `oauth_codes`,
-- `oauth_tokens`, `oauth_assertions`) are kept, rows and all. The previous
-- Worker keeps serving until the new build is deployed, and this migration runs
-- before that build, so dropping them here would make its OAuth endpoints fail
-- in that window and after a failed deploy. A later release drops them, once
-- the new code is live. Nothing in the new code reads them.

CREATE TABLE user (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL,
  image TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  app_user_id INTEGER
);

CREATE TABLE session (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  ip_address TEXT,
  user_agent TEXT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE
);
CREATE INDEX idx_session_user_id ON session (user_id);

CREATE TABLE account (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  access_token TEXT,
  refresh_token TEXT,
  id_token TEXT,
  access_token_expires_at INTEGER,
  refresh_token_expires_at INTEGER,
  scope TEXT,
  password TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_account_user_id ON account (user_id);

CREATE TABLE verification (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_verification_identifier ON verification (identifier);

CREATE TABLE jwks (
  id TEXT PRIMARY KEY,
  public_key TEXT NOT NULL,
  private_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  alg TEXT,
  crv TEXT
);

CREATE TABLE oauth_client (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL UNIQUE,
  client_secret TEXT,
  client_discovery_id TEXT,
  disabled INTEGER,
  skip_consent INTEGER,
  enable_end_session INTEGER,
  subject_type TEXT,
  scopes TEXT,
  client_credentials_scopes TEXT,
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  created_at INTEGER,
  updated_at INTEGER,
  name TEXT,
  uri TEXT,
  icon TEXT,
  contacts TEXT,
  tos TEXT,
  policy TEXT,
  software_id TEXT,
  software_version TEXT,
  software_statement TEXT,
  redirect_uris TEXT NOT NULL,
  post_logout_redirect_uris TEXT,
  backchannel_logout_uri TEXT,
  backchannel_logout_session_required INTEGER,
  token_endpoint_auth_method TEXT,
  application_type TEXT,
  jwks TEXT,
  jwks_uri TEXT,
  grant_types TEXT,
  response_types TEXT,
  require_p_k_c_e INTEGER,
  dpop_bound_access_tokens INTEGER,
  reference_id TEXT,
  metadata TEXT
);
CREATE INDEX idx_oauth_client_user_id ON oauth_client (user_id);

CREATE TABLE oauth_resource (
  id TEXT PRIMARY KEY,
  identifier TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  access_token_ttl INTEGER,
  refresh_token_ttl INTEGER,
  signing_algorithm TEXT,
  signing_key_id TEXT,
  allowed_scopes TEXT,
  custom_claims TEXT,
  dpop_bound_access_tokens_required INTEGER,
  disabled INTEGER,
  created_at INTEGER,
  updated_at INTEGER,
  policy_version INTEGER,
  metadata TEXT
);

CREATE TABLE oauth_client_resource (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  resource_id TEXT NOT NULL REFERENCES oauth_resource(identifier) ON DELETE CASCADE,
  metadata TEXT,
  created_at INTEGER
);
CREATE INDEX idx_oauth_client_resource_client_id ON oauth_client_resource (client_id);
CREATE INDEX idx_oauth_client_resource_resource_id ON oauth_client_resource (resource_id);

CREATE TABLE oauth_refresh_token (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  session_id TEXT REFERENCES session(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  expires_at INTEGER,
  created_at INTEGER,
  revoked INTEGER,
  rotated_at INTEGER,
  rotation_replay_response TEXT,
  rotation_replay_expires_at INTEGER,
  auth_time INTEGER,
  confirmation TEXT,
  scopes TEXT NOT NULL
);
CREATE INDEX idx_oauth_refresh_token_client_id ON oauth_refresh_token (client_id);
CREATE INDEX idx_oauth_refresh_token_session_id ON oauth_refresh_token (session_id);
CREATE INDEX idx_oauth_refresh_token_user_id ON oauth_refresh_token (user_id);
CREATE INDEX idx_oauth_refresh_token_authorization_code_id ON oauth_refresh_token (authorization_code_id);

CREATE TABLE oauth_access_token (
  id TEXT PRIMARY KEY,
  token TEXT UNIQUE,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  session_id TEXT REFERENCES session(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  reference_id TEXT,
  authorization_code_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  refresh_id TEXT REFERENCES oauth_refresh_token(id) ON DELETE CASCADE,
  expires_at INTEGER,
  created_at INTEGER,
  revoked INTEGER,
  confirmation TEXT,
  scopes TEXT NOT NULL
);
CREATE INDEX idx_oauth_access_token_client_id ON oauth_access_token (client_id);
CREATE INDEX idx_oauth_access_token_session_id ON oauth_access_token (session_id);
CREATE INDEX idx_oauth_access_token_user_id ON oauth_access_token (user_id);
CREATE INDEX idx_oauth_access_token_authorization_code_id ON oauth_access_token (authorization_code_id);
CREATE INDEX idx_oauth_access_token_refresh_id ON oauth_access_token (refresh_id);

CREATE TABLE oauth_consent (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES oauth_client(client_id) ON DELETE CASCADE,
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  reference_id TEXT,
  resources TEXT,
  requested_user_info_claims TEXT,
  scopes TEXT NOT NULL,
  created_at INTEGER,
  updated_at INTEGER
);
CREATE INDEX idx_oauth_consent_client_id ON oauth_consent (client_id);
CREATE INDEX idx_oauth_consent_user_id ON oauth_consent (user_id);

CREATE TABLE oauth_client_assertion (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

INSERT INTO user (id, name, email, email_verified, image, created_at, updated_at, app_user_id)
  SELECT 'app-user-' || u.id,
         COALESCE(u.name, u.email),
         u.email,
         1,
         u.picture,
         CAST(strftime('%s', COALESCE(u.created_at, 'now')) AS INTEGER) * 1000,
         CAST(strftime('%s', COALESCE(u.created_at, 'now')) AS INTEGER) * 1000,
         u.id
    FROM users u
   WHERE u.google_sub <> '__public__';

INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at)
  SELECT 'app-account-' || u.id,
         u.google_sub,
         'google',
         'app-user-' || u.id,
         CAST(strftime('%s', COALESCE(u.created_at, 'now')) AS INTEGER) * 1000,
         CAST(strftime('%s', COALESCE(u.created_at, 'now')) AS INTEGER) * 1000
    FROM users u
   WHERE u.google_sub <> '__public__';

-- Registrations: every client the old server knew, under its own client_id.
INSERT INTO oauth_client (id, client_id, client_secret, token_endpoint_auth_method,
                          name, redirect_uris, jwks_uri, icon, metadata,
                          created_at, updated_at)
  SELECT c.client_id,
         c.client_id,
         NULL,
         c.auth_method,
         c.client_name,
         c.redirect_uris,
         c.jwks_uri,
         c.logo_uri,
         json_object('kind', c.kind, 'fetched_at', c.fetched_at, 'expires_at', c.expires_at),
         CAST(strftime('%s', c.created_at) AS INTEGER) * 1000,
         CAST(strftime('%s', c.created_at) AS INTEGER) * 1000
    FROM oauth_clients c;

-- Approvals: each live grant of a person who is carried over and of a client
-- that is carried over.
INSERT INTO oauth_consent (id, client_id, user_id, scopes, created_at, updated_at)
  SELECT g.id,
         g.client_id,
         'app-user-' || g.user_id,
         g.scope,
         CAST(strftime('%s', g.created_at) AS INTEGER) * 1000,
         CAST(strftime('%s', g.created_at) AS INTEGER) * 1000
    FROM oauth_grants g
    JOIN oauth_clients c ON c.client_id = g.client_id
    JOIN users u ON u.id = g.user_id
   WHERE g.revoked_at IS NULL
     AND u.google_sub <> '__public__';

-- A carried client may ask for a token for the MCP endpoint, the one resource
-- this server protects, only when it is linked to that resource. Registrations
-- made from now on are linked when they are made; these are linked here, so
-- nobody registers again. The address is the one `MCP_RESOURCE` builds.
INSERT OR IGNORE INTO oauth_resource (id, identifier, name, disabled, policy_version, created_at, updated_at)
  VALUES ('mcp-resource', 'https://broadsheet.apps.mrida.ng/mcp', 'https://broadsheet.apps.mrida.ng/mcp', 0, 1,
          CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);

INSERT INTO oauth_client_resource (id, client_id, resource_id, created_at)
  SELECT 'carried-' || c.client_id || '-mcp', c.client_id, 'https://broadsheet.apps.mrida.ng/mcp',
         CAST(strftime('%s', 'now') AS INTEGER) * 1000
    FROM oauth_client c;
