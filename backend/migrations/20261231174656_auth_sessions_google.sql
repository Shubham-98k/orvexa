-- migrate:up
CREATE TABLE auth_sessions (
 id uuid PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX auth_sessions_expiry ON auth_sessions(expires_at);
ALTER TABLE users ADD COLUMN google_subject text UNIQUE;

-- migrate:down
ALTER TABLE users DROP COLUMN google_subject;
DROP TABLE auth_sessions;
