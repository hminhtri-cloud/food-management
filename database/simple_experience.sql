BEGIN;
ALTER TABLE ingredients ADD COLUMN IF NOT EXISTS selection_tip TEXT;
ALTER TABLE ingredients ADD COLUMN IF NOT EXISTS is_pantry_staple BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ingredients ADD COLUMN IF NOT EXISTS display_group VARCHAR(30) NOT NULL DEFAULT 'OTHER';
ALTER TABLE user_preferences ADD COLUMN IF NOT EXISTS pantry_enabled BOOLEAN NOT NULL DEFAULT TRUE;
CREATE TABLE IF NOT EXISTS workflow_requests (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  request_key UUID NOT NULL,
  operation VARCHAR(40) NOT NULL,
  fingerprint TEXT NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(user_id,request_key,operation)
);
CREATE INDEX IF NOT EXISTS cooking_sessions_user_recipe_idx ON cooking_sessions(user_id,recipe_id);
COMMIT;
