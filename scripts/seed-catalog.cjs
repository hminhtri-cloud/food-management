const fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const categorize=name=>{
 if(/nước dùng|viên nước dùng|bột nở|muối nở/.test(name.toLowerCase()))return'Gia vị';
 if(/sữa|kem|phô mai|bơ lạt|bơ mặn|bơ đun/.test(name.toLowerCase()))return'Sữa và chế phẩm';
 if(/trứng/.test(name.toLowerCase()))return'Trứng';
 if(/thịt|cừu|giăm bông|xúc xích|gà|heo|nạm bò|dồi huyết/.test(name.toLowerCase()))return'Thịt';
 if(/tôm|cá |mực|hải sản|phi lê cá/.test(name.toLowerCase()))return'Hải sản';
 if(/bột mì|bột ngô|tinh bột ngô|bột semolina|bột lúa|bột bánh|gạo|bún|mì |bánh mì|yến mạch|ngũ cốc/.test(name.toLowerCase()))return'Tinh bột';
 if(/đậu|hạt|hạnh nhân|óc chó/.test(name.toLowerCase()))return'Hạt và đậu';
 if(/táo|chuối|chanh|cam|dâu|mâm xôi|việt quất|nho|lựu|quả sung|mận|lý chua|dứa|trái cây/.test(name.toLowerCase()))return'Trái cây';
 if(/rau|cải|cà |bí |hành|tỏi|gừng|nấm|khoai|cần|hẹ|ớt chuông|củ |sả|ngò|thì là tây/.test(name.toLowerCase()))return'Rau';
 return'Gia vị';
};
async function seedCatalog(pool){
 const raw=await fs.readFile(path.resolve(__dirname,'../database/catalog/mealdb-catalog.json'),'utf8');const catalog=JSON.parse(raw);
 const client=await pool.connect();let inserted=0;
 try{await client.query('BEGIN');
  for(const name of new Set(catalog.recipes.flatMap(meal=>meal.ingredients.map(item=>categorize(item.name)))))await client.query('INSERT INTO ingredient_categories(name) VALUES($1) ON CONFLICT(name) DO NOTHING',[name]);
  await client.query("INSERT INTO regions(name) VALUES('Quốc tế') ON CONFLICT(name) DO NOTHING");const region=(await client.query("SELECT id FROM regions WHERE name='Quốc tế'")).rows[0].id;
  const ids=new Map();for(const ingredient of catalog.recipes.flatMap(meal=>meal.ingredients)){if(ids.has(ingredient.name))continue;
   await client.query('INSERT INTO ingredients(name,category_id,default_unit) SELECT $1,id,$2 FROM ingredient_categories WHERE name=$3 ON CONFLICT(name) DO NOTHING',[ingredient.name,ingredient.unit,categorize(ingredient.name)]);
   ids.set(ingredient.name,(await client.query('SELECT id FROM ingredients WHERE name=$1',[ingredient.name])).rows[0].id);
  }
  for(const meal of catalog.recipes){
   if(!/^\d+$/.test(meal.id)||!meal.ingredients.length)throw new Error('Catalog ID/ingredients invalid');
   const source=`https://www.themealdb.com/meal.php?c=${meal.id}`;
   const row=(await client.query(`INSERT INTO recipes(slug,name,region_id,dish_type,image_url,source_url,cuisine)
    VALUES($1,$2,$3,$4,$5,$6,'INTERNATIONAL') ON CONFLICT(slug) DO NOTHING RETURNING id`,[`mealdb-${meal.id}`,meal.name,region,meal.dishType,meal.image,source])).rows[0];
   if(!row)continue;inserted++;
   for(const item of meal.ingredients){if(!Number.isFinite(item.quantity)||item.quantity<=0||!item.unit)throw new Error('Catalog quantity invalid');await client.query('INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit) VALUES($1,$2,$3,$4)',[row.id,ids.get(item.name),item.quantity,item.unit]);}
  }
  await client.query('COMMIT');console.log(`Catalog: ${inserted} món mới; ${catalog.recipes.length} món nguồn, ${ids.size} nguyên liệu chuẩn; SHA256 ${createHash('sha256').update(raw).digest('hex')}`);
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
if(require.main===module){const pool=require('../src/config/database');seedCatalog(pool).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>pool.end());}
module.exports={seedCatalog,categorize};
