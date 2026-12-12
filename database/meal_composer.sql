BEGIN;
-- Backfill only on the first application; never overwrite later Admin classification.
DO $$ BEGIN
IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='recipes' AND column_name='dish_type') THEN
  ALTER TABLE recipes ADD COLUMN dish_type VARCHAR(20) NOT NULL DEFAULT 'OTHER'
    CHECK(dish_type IN ('SAVORY','SOUP','VEGETABLE','SALAD','STAPLE','SNACK','DESSERT','DRINK','OTHER'));
  UPDATE recipes SET dish_type=CASE
    WHEN LOWER(name) ~ '^(canh|súp|soup)\y|\ysoup\y' THEN 'SOUP'
    WHEN LOWER(name) ~ '^(chè|kem|trái cây|hoa quả|thạch|pudding|fruit salad)\y' THEN 'DESSERT'
    WHEN LOWER(name) ~ '^(nước ép|sinh tố|trà |cà phê|juice|smoothie)' THEN 'DRINK'
    WHEN LOWER(name) ~ '^(nem|chả giò|gỏi cuốn|snack)\y' THEN 'SNACK'
    WHEN LOWER(name) ~ '^(gỏi|nộm|salad)\y|\ysalad\y' THEN 'SALAD'
    WHEN LOWER(name) ~ '^(cơm|bún|mì|miến|phở|cháo|xôi|bánh mì|pasta|noodle|rice)\y' THEN 'STAPLE'
    WHEN LOWER(name) ~ '^(rau|cải|bông cải|su su|đậu que|cà rốt|broccoli|spinach)\y' THEN 'VEGETABLE'
    WHEN LOWER(name) ~ '\y(kho|chiên|rán|nướng|rim|rang|sốt|hấp|om|braised|grilled|fried|stew)\y' THEN 'SAVORY'
    ELSE 'OTHER' END;
END IF;
END $$;
CREATE INDEX IF NOT EXISTS recipes_dish_type_idx ON recipes(dish_type);
COMMIT;
