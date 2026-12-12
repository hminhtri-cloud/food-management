-- Công thức tham khảo có nguồn cụ thể, đã kiểm tra 2026-12-05.
-- Chỉ lưu nguyên liệu/định lượng và link nguồn; không sao chép hướng dẫn nấu.
-- Một mẻ súp theo nguồn cho 4 người; trái cây theo nguồn cho 6–8 người.
-- Số phần trong app là hệ số nhân mẻ cơ sở, không phải số người.
BEGIN;
INSERT INTO regions(name) VALUES('Quốc tế') ON CONFLICT(name) DO NOTHING;
INSERT INTO ingredient_categories(name) VALUES('Trái cây') ON CONFLICT(name) DO NOTHING;
INSERT INTO ingredients(category_id,name,default_unit)
SELECT c.id,v.name,v.unit FROM (VALUES
 ('Rau','Hành tây','củ'),('Rau','Khoai tây','củ'),('Gia vị','Dầu thực vật','ml'),
 ('Gia vị','Bột hạt ngò','tsp'),('Gia vị','Nước dùng rau','ml'),('Rau','Ngò rí đóng gói','gói'),
 ('Trái cây','Kiwi','quả'),('Trái cây','Xoài','quả'),('Trái cây','Dứa','g'),
 ('Trái cây','Nho','g'),('Trái cây','Dâu và quả mọng','g'),('Trái cây','Cam','quả')
)v(category,name,unit) JOIN ingredient_categories c ON c.name=v.category ON CONFLICT(name) DO NOTHING;
INSERT INTO recipes(slug,name,region_id,dish_type,image_url,source_url,cuisine)
SELECT v.slug,v.name,r.id,v.type,v.image,v.source,'INTERNATIONAL' FROM (VALUES
 ('sup-ca-rot-rau-mui-tham-khao','Súp cà rốt rau mùi','SOUP',
  'https://images.immediate.co.uk/production/volatile/sites/30/2010/12/carrot-and-coriander-soup-recipe-e71fd8f.jpg?resize=695,632',
  'https://www.bbcgoodfood.com/recipes/carrot-coriander-soup'),
 ('trai-cay-tron-tham-khao','Trái cây trộn','DESSERT',
  'https://images.production.immediate.co.uk/volatile/sites/30/2020/08/fruit-salad-9e9687f.jpg?quality=90&resize=440,400',
  'https://www.bbcgoodfood.com/recipes/fruit-salad')
)v(slug,name,type,image,source) JOIN regions r ON r.name='Quốc tế' ON CONFLICT(slug) DO NOTHING;
INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit)
SELECT r.id,i.id,v.quantity,v.unit FROM (VALUES
 ('sup-ca-rot-rau-mui-tham-khao','Dầu thực vật',1,'tbsp'),
 ('sup-ca-rot-rau-mui-tham-khao','Hành tây',1,'củ'),
 ('sup-ca-rot-rau-mui-tham-khao','Bột hạt ngò',1,'tsp'),
 ('sup-ca-rot-rau-mui-tham-khao','Khoai tây',1,'củ'),
 ('sup-ca-rot-rau-mui-tham-khao','Cà rốt',450,'g'),
 ('sup-ca-rot-rau-mui-tham-khao','Nước dùng rau',1200,'ml'),
 ('sup-ca-rot-rau-mui-tham-khao','Ngò rí đóng gói',0.5,'gói'),
 ('trai-cay-tron-tham-khao','Kiwi',2,'quả'),('trai-cay-tron-tham-khao','Xoài',1,'quả'),
 ('trai-cay-tron-tham-khao','Dứa',150,'g'),('trai-cay-tron-tham-khao','Nho',100,'g'),
 ('trai-cay-tron-tham-khao','Dâu và quả mọng',400,'g'),('trai-cay-tron-tham-khao','Cam',1,'quả')
)v(slug,name,quantity,unit) JOIN recipes r ON r.slug=v.slug JOIN ingredients i ON i.name=v.name
ON CONFLICT(recipe_id,ingredient_id) DO NOTHING;
COMMIT;
