BEGIN;
DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='recipes' AND column_name='cuisine') THEN
 ALTER TABLE recipes ADD COLUMN cuisine VARCHAR(20) NOT NULL DEFAULT 'VIETNAMESE' CHECK(cuisine IN ('VIETNAMESE','INTERNATIONAL'));
 UPDATE recipes SET cuisine='INTERNATIONAL' WHERE region_id IN(SELECT id FROM regions WHERE name='Quốc tế');
END IF;
END $$;
CREATE INDEX IF NOT EXISTS recipes_cuisine_idx ON recipes(cuisine);
-- Real recipes sometimes specify seasoning to taste or a count range. Preserve the
-- source text instead of fabricating an exact amount; automatic cooking rejects it.
ALTER TABLE recipe_ingredients ALTER COLUMN quantity DROP NOT NULL;
ALTER TABLE recipe_ingredients ADD COLUMN IF NOT EXISTS measure_text VARCHAR(500);
ALTER TABLE recipes ADD COLUMN IF NOT EXISTS quantity_notes TEXT;
DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conname='recipe_ingredients_source_measure_check' AND conrelid='recipe_ingredients'::regclass) THEN
 ALTER TABLE recipe_ingredients ADD CONSTRAINT recipe_ingredients_source_measure_check CHECK(quantity IS NOT NULL OR (measure_text IS NOT NULL AND LENGTH(BTRIM(measure_text))>0));
END IF;
END $$;
INSERT INTO units(code,name,conversion_group,base_factor,aliases) VALUES
 ('con','Con (không tự đổi sang kg)','animal_count',1,'[]'),
 ('khứa','Khứa cá theo nguồn','fish_cut',1,'[]'),
 ('bìa','Bìa đậu phụ theo nguồn','tofu_slab',1,'[]'),
 ('mớ','Mớ rau theo nguồn','source_bundle',1,'[]'),
 ('lá','Lá','leaf',1,'[]'),
 ('bát','Bát theo nguồn (không tự đổi ml)','source_bowl',1,'[]'),
 ('chén','Chén theo nguồn (không tự đổi ml)','source_small_bowl',1,'[]'),
 ('tô','Tô theo nguồn','source_large_bowl',1,'[]'),
 ('âu','Âu theo nguồn','source_serving_bowl',1,'[]'),
 ('thìa','Thìa theo nguồn (chưa rõ kích thước)','source_spoon',1,'[]'),
 ('muỗng','Muỗng theo nguồn (chưa rõ kích thước)','source_spoon_alt',1,'[]'),
 ('gói','Gói theo nguồn','packet',1,'[]'),
 ('miếng','Miếng','source_slice_piece',1,'[]')
ON CONFLICT(code) DO NOTHING;
COMMIT;
