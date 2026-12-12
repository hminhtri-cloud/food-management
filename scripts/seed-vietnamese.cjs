const fs=require('node:fs/promises'),path=require('node:path');
const category=name=>{
 const value=name.toLowerCase();if(/nước dùng|hạt nêm|bột canh/.test(value))return'Gia vị';
 if(/trứng/.test(value))return'Trứng';if(/^cá |tôm|cua|hến|ngao/.test(value))return'Hải sản';
 if(/thịt|sườn|xương|giò|gà|tai heo|bì lợn/.test(value))return'Thịt';
 if(/gạo|^cơm|^bún|miến|bánh tráng|bánh đa|bột năng|bột sắn|bột nếp|bột báng|tinh bột ngô/.test(value))return'Tinh bột';
 if(/đậu|hạt sen|lạc|vừng/.test(value))return'Hạt và đậu';
 if(/nước |dầu |muối|đường|bột|tiêu|tương|mắm|giấm|rượu|sốt|mật ong|tinh dầu/.test(value))return'Gia vị';
 if(/chanh|dứa|vải|đu đủ|cùi dừa|dừa|sấu|khế|me ngào|táo đỏ/.test(value))return'Trái cây';
 return'Rau';
};
async function seedVietnamese(pool){
 const data=JSON.parse(await fs.readFile(path.resolve(__dirname,'../database/catalog/vietnamese-catalog.json'),'utf8'));const client=await pool.connect();let added=0;
 try{await client.query('BEGIN');
 for(const name of new Set(data.recipes.flatMap(recipe=>recipe.ingredients.map(item=>category(item.name)))))await client.query('INSERT INTO ingredient_categories(name) VALUES($1) ON CONFLICT(name) DO NOTHING',[name]);
 await client.query("INSERT INTO regions(name) VALUES('Việt Nam') ON CONFLICT(name) DO NOTHING");const region=(await client.query("SELECT id FROM regions WHERE name='Việt Nam'")).rows[0].id;
 const ingredients=new Map();for(const recipe of data.recipes)for(const item of recipe.ingredients){if(ingredients.has(item.name))continue;
  if(/^\d|^(gia vị|các gia vị|đỏ$|vàng$)/i.test(item.name))throw new Error('Tên nguyên liệu cần biên tập: '+item.name);
  await client.query('INSERT INTO ingredients(name,category_id,default_unit) SELECT $1,id,$2 FROM ingredient_categories WHERE name=$3 ON CONFLICT(name) DO NOTHING',[item.name,item.unit,category(item.name)]);
  ingredients.set(item.name,(await client.query('SELECT id FROM ingredients WHERE name=$1',[item.name])).rows[0].id);
 }
 for(const recipe of data.recipes){const created=(await client.query(`INSERT INTO recipes(slug,name,region_id,cuisine,dish_type,image_url,source_url,quantity_notes)
  VALUES($1,$2,$3,'VIETNAMESE',$4,$5,$6,$7) ON CONFLICT(slug) DO NOTHING RETURNING id`,[recipe.slug,recipe.name,region,recipe.dishType,recipe.imageUrl,recipe.sourceUrl,recipe.quantityNotes])).rows[0];if(!created)continue;added++;
  for(const item of recipe.ingredients)await client.query('INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit,measure_text) VALUES($1,$2,$3,$4,$5)',[created.id,ingredients.get(item.name),item.quantity,item.unit,item.measureText.slice(0,500)]);
 }
 await client.query('COMMIT');console.log(`Kho món Việt: ${added} món mới; ${data.recipes.length} món nguồn, ${ingredients.size} nguyên liệu chuẩn; giữ nguyên định lượng chưa xác định.`);
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
if(require.main===module){const pool=require('../src/config/database');seedVietnamese(pool).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>pool.end());}
module.exports={seedVietnamese,category};
