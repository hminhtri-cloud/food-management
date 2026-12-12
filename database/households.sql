BEGIN;
CREATE TABLE IF NOT EXISTS households (
  id SERIAL PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  invite_hash TEXT UNIQUE,
  invite_expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS household_members (
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY(household_id,user_id)
);
CREATE INDEX IF NOT EXISTS household_members_user ON household_members(user_id);
CREATE TABLE IF NOT EXISTS household_ingredients (
  id SERIAL PRIMARY KEY,
  household_id INTEGER NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  ingredient_id INTEGER NOT NULL REFERENCES ingredients(id),
  added_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  quantity NUMERIC(10,2) NOT NULL CHECK(quantity >= 0),
  unit VARCHAR(30) NOT NULL,
  expires_at DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS household_ingredients_household ON household_ingredients(household_id);
COMMIT;
