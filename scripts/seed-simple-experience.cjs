const {normalize}=require('../src/modules/ai/geminiService');
const fruits=[
 ['Dưa hấu','dua-hau','Watermelon','Vỏ chắc, không nứt hoặc dập; tránh cuống mốc và phần vỏ mềm.'],
 ['Dứa','thom','Pineapple','Chọn quả có mùi thơm nhẹ ở đáy, mắt đều, không rỉ nước hoặc có mùi lên men.'],
 ['Chuối','chuoi','Bananas','Chọn nải còn chắc cuống, vỏ không rách; mua hơi xanh nếu để vài ngày.'],
 ['Táo','tao','Apples','Chọn quả chắc tay, vỏ lành, không có vùng mềm hoặc dập.'],
 ['Cam','cam','Oranges','Chọn quả nặng tay so với kích thước, vỏ không mềm nhũn hay mốc.'],
 ['Xoài','xoai','Mango','Chọn quả thơm nhẹ, ấn hơi mềm; tránh vỏ thâm ướt hoặc mùi lên men.'],
 ['Nho','nho','Grapes','Chọn chùm cuống còn tươi, quả bám chắc, không mốc hoặc chảy nước.'],
 ['Dâu tây','dau-tay','Strawberries','Chọn quả khô ráo, cuống xanh; tránh hộp có quả mốc hoặc nước đọng.'],
 ['Đu đủ','du-du',null,'Chọn quả vỏ nguyên, hơi mềm đều khi chín; tránh phần mềm nhũn hoặc rỉ nhựa bất thường.'],
 ['Ổi','oi',null,'Chọn quả chắc, vỏ không dập hay có lỗ sâu; tránh quả mềm nhũn.'],
 ['Thanh long','thanh-long',null,'Chọn vỏ căng, tai còn tươi, không có vùng nhũn hoặc nứt.'],
 ['Bưởi','buoi',null,'Chọn quả chắc, nặng tay so với kích thước, vỏ không có vùng mềm hoặc mốc.'],
];
const groups={'Trái cây':'FRUIT','Rau':'VEGETABLE','Thịt':'MEAT','Hải sản':'SEAFOOD','Trứng':'DAIRY','Sữa và chế phẩm':'DAIRY','Tinh bột':'STAPLE','Gia vị':'STAPLE','Hạt':'STAPLE','Hạt và đậu':'STAPLE'};
const genericTips={FRUIT:'Chọn quả nguyên vỏ, không dập, mốc hoặc có mùi lên men.',VEGETABLE:'Chọn rau lá tươi, cuống còn chắc, không úng hoặc có mùi lạ.',MEAT:'Chọn thịt được giữ lạnh, không nhớt hoặc có mùi lạ; kiểm tra hạn dùng.',SEAFOOD:'Chọn hải sản được giữ lạnh, thịt chắc, không có mùi bất thường.',DAIRY:'Kiểm tra hạn dùng, bao bì nguyên vẹn và bảo quản đúng nhiệt độ ghi trên nhãn.',STAPLE:'Chọn bao bì kín, còn hạn; tránh nguyên liệu ẩm, mốc hoặc có mọt.',OTHER:'Chọn sản phẩm còn hạn, bao bì nguyên vẹn và không có dấu hiệu hư hỏng.'};
const staples=new Set(['Gạo','Muối','Đường','Đường trắng','Đường cát','Đường cát trắng','Đường nâu','Đường kính','Đường kính trắng','Đường bột','Hạt tiêu','Tiêu đen','Tiêu xay','Bột ngọt','Hạt nêm','Nước mắm','Nước tương','Xì dầu','Dầu ăn','Dầu thực vật','Tỏi','Hành tím','Hành lá','Hành tây','Ớt','Ớt tươi','Nước','Rice','Salt','Sugar','White Sugar','Caster Sugar','Granulated Sugar','Brown Sugar','Icing Sugar','Black Pepper','Pepper','Garlic','Onion','Onions','Spring Onions','Vegetable Oil','Oil','Soy Sauce','Fish Sauce','Water'].map(normalize));
async function seedSimple(pool){
 const client=await pool.connect();let inserted=0;
 try{
  await client.query('BEGIN');
  await client.query("INSERT INTO ingredient_categories(name) VALUES('Trái cây') ON CONFLICT(name) DO NOTHING");
  await client.query("INSERT INTO regions(name) VALUES('Miền Nam') ON CONFLICT(name) DO NOTHING");
  const category=(await client.query("SELECT id FROM ingredient_categories WHERE name='Trái cây'")).rows[0].id;
  const region=(await client.query("SELECT id FROM regions WHERE name='Miền Nam'")).rows[0].id;
  for(const [name,key,image,tip]of fruits){
   await client.query("INSERT INTO ingredients(name,category_id,default_unit,selection_tip,display_group) VALUES($1,$2,'kg',$3,'FRUIT') ON CONFLICT(name) DO NOTHING",[name,category,tip]);
   // Set simple defaults once, never convert existing fridge lots or overwrite later admin edits.
   await client.query("UPDATE ingredients SET default_unit='kg',selection_tip=$2,display_group='FRUIT',category_id=$3 WHERE name=$1 AND display_group='OTHER'",[name,tip,category]);
   const ingredient=(await client.query('SELECT id FROM ingredients WHERE name=$1',[name])).rows[0].id;
   const recipe=(await client.query(`INSERT INTO recipes(slug,name,region_id,dish_type,cuisine,image_url,source_url)
    VALUES($1,$2,$3,'DESSERT','VIETNAMESE',$4,'https://www.myplate.gov/food-groups/fruits') ON CONFLICT(slug) DO NOTHING RETURNING id`,
    ['simple-fruit-'+key,name+' tráng miệng',region,image?'https://www.themealdb.com/images/ingredients/'+image+'.png':null])).rows[0];
   if(recipe){await client.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit,measure_text) VALUES($1,$2,0.2,'kg','Khẩu phần gợi ý của Bếp Nhà: 200 g; có thể chỉnh theo nhu cầu')",[recipe.id,ingredient]);inserted++;}
  }
  const rows=(await client.query('SELECT i.id,i.name,i.display_group,c.name AS category FROM ingredients i LEFT JOIN ingredient_categories c ON c.id=i.category_id')).rows;
  for(const item of rows){
   const group=groups[item.category]||'OTHER';
   await client.query("UPDATE ingredients SET display_group=CASE WHEN display_group='OTHER' THEN $2 ELSE display_group END,selection_tip=COALESCE(selection_tip,$3),default_unit=COALESCE(NULLIF(default_unit,''),'g'),is_pantry_staple=is_pantry_staple OR $4 WHERE id=$1",[item.id,group,genericTips[group],staples.has(normalize(item.name))]);
  }
  await client.query('COMMIT');console.log(`Simple experience: ${inserted} món trái cây mới; ${rows.length} nguyên liệu có nhóm/đơn vị/mẹo chọn; không sửa tồn kho.`);
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
module.exports={seedSimple,fruits,staples};
if(require.main===module){const pool=require('../src/config/database');seedSimple(pool).catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>pool.end());}
