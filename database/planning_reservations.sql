BEGIN;
ALTER TABLE meal_plans ADD COLUMN IF NOT EXISTS cooking_session_id INTEGER REFERENCES cooking_sessions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS meal_plans_pending_idx ON meal_plans(user_id,planned_date) WHERE cooking_session_id IS NULL;
INSERT INTO units(code,name,conversion_group,base_factor,aliases) VALUES
 ('cup','Cup theo nguồn (không tự đổi sang ml)','source_cup',1,'["cups"]'),
 ('lon','Lon / hộp theo nguồn','can',1,'["can","tin"]'),
 ('nhúm','Nhúm theo nguồn','pinch',1,'["pinch"]'),
 ('nắm','Nắm theo nguồn','handful',1,'["handful"]'),
 ('lát','Lát','slice',1,'["slice"]'),
 ('nhánh','Nhánh','sprig',1,'["sprig"]'),
 ('thanh','Thanh','stick',1,'["stick"]'),
 ('tép','Tép tỏi','garlic_clove',1,'["clove"]')
ON CONFLICT(code) DO NOTHING;
COMMIT;
