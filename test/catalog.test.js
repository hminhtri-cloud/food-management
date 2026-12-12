const {test}=require('node:test'),assert=require('node:assert/strict');
const {parseMeasure}=require('../scripts/catalog-normalizer.cjs');
const catalog=require('../database/catalog/mealdb-catalog.json');
test('Định lượng nguồn: phân số, lb/oz, hộp có khối lượng; không đoán khoảng hoặc gia giảm',()=>{
 assert.deepEqual(parseMeasure('1/2 tbsp','oil'),{quantity:0.5,unit:'tbsp'});assert.deepEqual(parseMeasure('1 1/2 cups','milk'),{quantity:1.5,unit:'cup'});assert.deepEqual(parseMeasure('2 x 400g tins','tomatoes'),{quantity:800,unit:'g'});assert.deepEqual(parseMeasure('1 lb','beef'),{quantity:453.59,unit:'g'});
 for(const text of['to taste','garnish','2-3','some','1 or 2','','1','1/2'])assert.equal(parseMeasure(text,'salt'),null,text);
 assert.equal(parseMeasure('1','chicken stock'),null);assert.equal(parseMeasure('2','soy sauce'),null);
});
test('Bộ seed có nguồn, tên Việt, phân loại và định lượng dương; ID nguyên liệu không lặp trong món',()=>{
 assert.ok(catalog.recipes.length>=100);const ids=new Set();
 const types=require('../src/modules/catalog/dishTypes').types.map(type=>type.code);
 for(const meal of catalog.recipes){assert.ok(!ids.has(meal.id));ids.add(meal.id);assert.match(meal.id,/^\d+$/);assert.ok(types.includes(meal.dishType));assert.ok(meal.name&&meal.originalName);assert.match(meal.image,/^https:\/\//);assert.ok(meal.ingredients.length>=2);
  const names=new Set();for(const item of meal.ingredients){assert.ok(!names.has(item.name),meal.name+': '+item.name);names.add(item.name);assert.ok(Number.isFinite(item.quantity)&&item.quantity>0);assert.equal(Number(item.quantity.toFixed(2)),item.quantity);assert.ok(item.unit&&item.measure&&item.sourceName);}
 }
});
test('Kho Việt có đúng món quen thuộc, URL nguồn thật và không bịa lượng nêm/range',()=>{
 const data=require('../database/catalog/vietnamese-catalog.json'),{parsePart}=require('../scripts/prepare-vietnamese.cjs');assert.ok(data.recipes.length>=75);
 for(const name of['Canh chua cá lóc','Thịt kho tiêu','Thịt kho tàu','Rau muống luộc'])assert.ok(data.recipes.some(recipe=>recipe.name===name),name);
 for(const recipe of data.recipes){assert.equal(recipe.cuisine,'VIETNAMESE');assert.match(recipe.sourceUrl,/^https:\/\/cookbeo\.com\/recipes\//);const names=new Set();for(const item of recipe.ingredients){assert.ok(item.name&&!/^\d|^(gia vị|các gia vị|đỏ$|vàng$)/i.test(item.name));assert.ok(!names.has(item.name));names.add(item.name);assert.ok(item.measureText);if(item.quantity!==null)assert.ok(Number.isFinite(item.quantity)&&item.quantity>0);}}
 assert.equal(parsePart('Đậu bắp: 4-5 trái').quantity,null);assert.equal(parsePart('400g thịt heo').quantity,400);assert.equal(parsePart('Hạt tiêu đen xay').quantity,null);
 const {category}=require('../scripts/seed-vietnamese.cjs');assert.equal(category('Thịt cua'),'Hải sản');assert.equal(category('Thịt ba chỉ'),'Thịt');assert.equal(category('Rau ngót'),'Rau');
});
