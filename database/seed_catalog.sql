-- Hai công thức tham khảo có ảnh và link bài viết cụ thể; định lượng cho một mẻ cơ sở.
-- Nguồn: BBC Good Food qua TheMealDB IDs 53232/53235. Không sao chép hướng dẫn nấu.
-- Vùng miền là nhãn biên tập cho bộ lọc, không khẳng định nguồn gốc độc quyền của món.
BEGIN;
INSERT INTO ingredient_categories(name) VALUES('Rau'),('Thịt'),('Gia vị'),('Tinh bột'),('Hạt') ON CONFLICT(name) DO NOTHING;
INSERT INTO regions(name) VALUES('Miền Nam') ON CONFLICT(name) DO NOTHING;
INSERT INTO ingredients(category_id,name,default_unit)
SELECT c.id,v.name,v.unit FROM (VALUES
 ('Tinh bột','Bún gạo','g'),('Rau','Cà rốt','củ'),('Rau','Dưa leo','quả'),
 ('Thịt','Ức gà chín','cái'),('Rau','Củ cải đỏ','g'),('Rau','Hành tây đỏ','củ'),
 ('Rau','Bạc hà','bó'),('Hạt','Đậu phộng','g'),('Rau','Ớt đỏ','quả'),
 ('Rau','Chanh','quả'),('Gia vị','Nước mắm','ml'),('Gia vị','Nước tương','ml'),
 ('Gia vị','Dầu mè','ml'),('Gia vị','Dầu đậu phộng','ml'),('Thịt','Thịt heo','g'),
 ('Rau','Hành tím','củ'),('Gia vị','Gừng xay','tbsp'),('Gia vị','Đường nâu','g'),
 ('Gia vị','Tương ớt','tsp'),('Rau','Hành lá','cây'),('Gia vị','Nước lọc','ml')
)v(category,name,unit) JOIN ingredient_categories c ON c.name=v.category ON CONFLICT(name) DO NOTHING;
INSERT INTO recipes(slug,name,region_id,image_url,source_url,dish_type)
SELECT v.slug,v.name,r.id,v.image,v.source,CASE WHEN v.slug='goi-ga-rau-cu-tham-khao' THEN 'SALAD' ELSE 'SAVORY' END FROM (VALUES
 ('goi-ga-rau-cu-tham-khao','Gỏi gà rau củ',
 'https://www.themealdb.com/images/media/meals/pk8wtn1763758591.jpg',
 'https://www.bbcgoodfood.com/recipes/vietnamese-chicken-salad'),
 ('thit-heo-sot-caramel-tham-khao','Thịt heo sốt caramel',
 'https://www.themealdb.com/images/media/meals/4mzt101763761546.jpg',
 'https://www.bbcgoodfood.com/recipes/vietnamese-style-caramel-pork')
)v(slug,name,image,source) JOIN regions r ON r.name='Miền Nam' ON CONFLICT(slug) DO NOTHING;
INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit)
SELECT r.id,i.id,v.quantity,v.unit FROM (VALUES
 ('goi-ga-rau-cu-tham-khao','Bún gạo',140,'g'),('goi-ga-rau-cu-tham-khao','Cà rốt',1,'củ'),
 ('goi-ga-rau-cu-tham-khao','Dưa leo',0.5,'quả'),('goi-ga-rau-cu-tham-khao','Ức gà chín',2,'cái'),
 ('goi-ga-rau-cu-tham-khao','Củ cải đỏ',50,'g'),('goi-ga-rau-cu-tham-khao','Hành tây đỏ',0.5,'củ'),
 ('goi-ga-rau-cu-tham-khao','Bạc hà',1,'bó'),('goi-ga-rau-cu-tham-khao','Đậu phộng',25,'g'),
 ('goi-ga-rau-cu-tham-khao','Ớt đỏ',1,'quả'),('goi-ga-rau-cu-tham-khao','Chanh',1,'quả'),
 ('goi-ga-rau-cu-tham-khao','Nước mắm',1.5,'tbsp'),('goi-ga-rau-cu-tham-khao','Nước tương',1.5,'tbsp'),
 ('goi-ga-rau-cu-tham-khao','Dầu mè',1.5,'tbsp'),
 ('thit-heo-sot-caramel-tham-khao','Dầu đậu phộng',1.5,'tbsp'),('thit-heo-sot-caramel-tham-khao','Thịt heo',500,'g'),
 ('thit-heo-sot-caramel-tham-khao','Hành tím',2,'củ'),('thit-heo-sot-caramel-tham-khao','Gừng xay',1,'tbsp'),
 ('thit-heo-sot-caramel-tham-khao','Ớt đỏ',1,'quả'),('thit-heo-sot-caramel-tham-khao','Đường nâu',75,'g'),
 ('thit-heo-sot-caramel-tham-khao','Nước mắm',1,'tbsp'),('thit-heo-sot-caramel-tham-khao','Tương ớt',2,'tsp'),
 ('thit-heo-sot-caramel-tham-khao','Hành lá',4,'cây'),('thit-heo-sot-caramel-tham-khao','Nước lọc',200,'ml')
)v(slug,name,quantity,unit) JOIN recipes r ON r.slug=v.slug JOIN ingredients i ON i.name=v.name
ON CONFLICT(recipe_id,ingredient_id) DO NOTHING;
COMMIT;
