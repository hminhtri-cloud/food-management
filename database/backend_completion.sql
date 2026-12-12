BEGIN;
INSERT INTO units(code,name,conversion_group,base_factor,aliases) VALUES
 ('tbsp','Muỗng canh chuẩn 15 ml','volume',15,'["tablespoon","muỗng canh chuẩn"]'),
 ('tsp','Muỗng cà phê chuẩn 5 ml','volume',5,'["teaspoon","muỗng cà phê chuẩn"]'),
 ('củ','Củ','root',1,'["cu"]'),('cây','Cây','stalk',1,'["cay"]')
ON CONFLICT(code) DO NOTHING;
ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_verified_at TIMESTAMPTZ;
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS device_name VARCHAR(150);
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS user_agent VARCHAR(500);
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS last_used_at TIMESTAMPTZ;
ALTER TABLE refresh_tokens ADD COLUMN IF NOT EXISTS token_version INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS refresh_tokens_user_idx ON refresh_tokens(user_id);

CREATE TABLE IF NOT EXISTS fridge_adjustments (
 id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 fridge_item_id INTEGER NOT NULL, ingredient_id INTEGER REFERENCES ingredients(id) ON DELETE SET NULL,
 ingredient_name VARCHAR(150) NOT NULL, category_name VARCHAR(100),
 quantity NUMERIC(10,2) NOT NULL CHECK(quantity>0), unit VARCHAR(30) NOT NULL,
 reason VARCHAR(20) NOT NULL CHECK(reason IN ('USED','EXPIRED','SPOILED','OTHER')),
 note VARCHAR(1000), request_key UUID NOT NULL, request_hash VARCHAR(64) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(user_id,request_key)
);
CREATE INDEX IF NOT EXISTS fridge_adjustments_user_time_idx ON fridge_adjustments(user_id,created_at);
CREATE TABLE IF NOT EXISTS meal_plans (
 id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 recipe_id INTEGER REFERENCES recipes(id) ON DELETE SET NULL, recipe_name VARCHAR(200) NOT NULL,
 planned_date DATE NOT NULL, meal VARCHAR(10) NOT NULL CHECK(meal IN ('BREAKFAST','LUNCH','DINNER','SNACK')),
 servings INTEGER NOT NULL CHECK(servings BETWEEN 1 AND 100), note VARCHAR(1000),
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS meal_plans_user_date_idx ON meal_plans(user_id,planned_date);
CREATE TABLE IF NOT EXISTS recipe_reviews (
 id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
 rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5), comment VARCHAR(2000),
 visible BOOLEAN NOT NULL DEFAULT TRUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(user_id,recipe_id)
);
CREATE INDEX IF NOT EXISTS recipe_reviews_recipe_idx ON recipe_reviews(recipe_id);
CREATE TABLE IF NOT EXISTS media_assets (
 id UUID PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 filename VARCHAR(100) NOT NULL UNIQUE, content_type VARCHAR(50) NOT NULL,
 size INTEGER NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS contact_otps (
 id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 purpose VARCHAR(20) NOT NULL CHECK(purpose IN ('VERIFY','RESET')),
 channel VARCHAR(10) NOT NULL CHECK(channel IN ('EMAIL','SMS')),
 destination VARCHAR(255) NOT NULL, otp_hash TEXT NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0, expires_at TIMESTAMPTZ NOT NULL,
 used_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS contact_otps_lookup_idx ON contact_otps(user_id,purpose,channel,id DESC);
CREATE TABLE IF NOT EXISTS rate_limit_buckets (
 key VARCHAR(64) NOT NULL, window_start BIGINT NOT NULL, hits INTEGER NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL, PRIMARY KEY(key,window_start)
);
CREATE INDEX IF NOT EXISTS rate_limit_expiry_idx ON rate_limit_buckets(expires_at);
COMMIT;
