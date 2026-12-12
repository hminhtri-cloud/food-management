const {before,after,test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const jwt=require('jsonwebtoken'),bcrypt=require('bcrypt');
const app=require('../server'),admin=require('../admin-server'),pool=require('../src/config/database');
const prefix=`day-${randomUUID()}`,users=[],tokens=[],recipes=[];
let server,adminServer,base,adminBase,ingredient,region;
const day='2097-01-15';
const request=async(path,method='GET',data,as=0,root=base)=>{const r=await fetch(root+'/api'+path,{method,headers:{Authorization:`Bearer ${tokens[as]}`,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});return {status:r.status,body:await r.json()};};
const read=async(date=day,as=0)=>(await request('/meal-plans/day?date='+date,'GET',undefined,as)).body;
const entry=(n,meal='LUNCH',servings=1)=>({recipeId:recipes[n],meal,servings,note:null});
before(async()=>{
 const hash=await bcrypt.hash('Planner-test-123',4);
 for(let n=0;n<3;n++){const user=(await pool.query('INSERT INTO users(email,password_hash,role) VALUES($1,$2,$3) RETURNING id',[`${prefix}-${n}@example.com`,hash,n===2?'ADMIN':'USER'])).rows[0].id;users.push(user);tokens.push(jwt.sign({userId:user},process.env.JWT_ACCESS_SECRET,{expiresIn:'15m'}));}
 ingredient=(await pool.query('INSERT INTO ingredients(name,default_unit) VALUES($1,\'g\') RETURNING id',[prefix])).rows[0].id;
 region=(await pool.query('INSERT INTO regions(name) VALUES($1) RETURNING id',[prefix])).rows[0].id;
 for(const [n,type]of['SAVORY','SAVORY','SOUP','DESSERT'].entries()){const recipe=(await pool.query("INSERT INTO recipes(slug,name,region_id,dish_type,source_url) VALUES($1,$1,$2,$3,'https://example.com/guide') RETURNING id",[`${prefix}-${n}`,region,type])).rows[0].id;recipes.push(recipe);await pool.query("INSERT INTO recipe_ingredients VALUES($1,$2,10,'g')",[recipe,ingredient]);}
 server=app.listen(0,'127.0.0.1');adminServer=admin.listen(0,'127.0.0.1');await Promise.all([server,adminServer].map(value=>new Promise(resolve=>value.once('listening',resolve))));base=`http://127.0.0.1:${server.address().port}`;adminBase=`http://127.0.0.1:${adminServer.address().port}`;
});
after(async()=>{for(const value of[server,adminServer])if(value)await new Promise(resolve=>value.close(resolve));try{await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);await pool.query('DELETE FROM recipes WHERE slug LIKE $1',[prefix+'%']);if(ingredient)await pool.query('DELETE FROM ingredients WHERE id=$1',[ingredient]);if(region)await pool.query('DELETE FROM regions WHERE id=$1',[region]);}finally{await pool.end();}});
test('Lưu một ngày có trưa 2 mặn 1 canh 1 tráng miệng và tối 2 mặn 1 canh; retry không lặp',async()=>{
 const original=await read();assert.equal(original.plans.length,0);
 const plans=[entry(0),entry(1),entry(2),entry(3),entry(0,'DINNER'),entry(1,'DINNER'),entry(2,'DINNER',2)];
 const command={date:day,revision:original.revision,plans};
 const responses=await Promise.all([request('/meal-plans/day','PUT',command),request('/meal-plans/day','PUT',command)]);assert.deepEqual(responses.map(r=>r.status),[200,200]);
 assert.equal(responses[0].body.plans.length,7);assert.deepEqual(responses[0].body.plans.map(item=>item.id),responses[1].body.plans.map(item=>item.id));
 const result=await read();assert.equal(result.plans.filter(item=>item.meal==='LUNCH').length,4);assert.equal(result.plans.filter(item=>item.meal==='DINNER').length,3);assert.equal(result.plans.find(item=>item.meal==='DINNER'&&item.recipeId===recipes[2]).servings,2);
 const shopping=await request('/meal-plans/shopping-list','POST',{from:day,to:day});assert.equal(shopping.status,201);assert.equal(shopping.body.items.length,1);assert.equal(shopping.body.items[0].quantity,80);
});
test('Sửa nhiều bữa giữ ID, lưu ghi chú, thêm/xóa trong một lần và không tác động ngày khác',async()=>{
 const other='2097-01-16',before=await read();const otherPlan=await request('/meal-plans','POST',{recipeId:recipes[0],plannedDate:other,meal:'BREAKFAST',servings:1});assert.equal(otherPlan.status,201);
 const plans=before.plans.filter(item=>item.recipeId!==recipes[3]).map(item=>({...item,servings:item.meal==='LUNCH'?2:item.servings,note:'Nấu cho gia đình'}));plans.push(entry(3,'SNACK'));
 const result=await request('/meal-plans/day','PUT',{date:day,revision:before.revision,plans});assert.equal(result.status,200);assert.equal(result.body.plans.length,7);assert.ok(result.body.plans.some(item=>item.meal==='SNACK'));assert.equal(result.body.plans.find(item=>item.id===before.plans[0].id).note,'Nấu cho gia đình');
 assert.equal((await read(other)).plans.length,1);
});
test('Xung đột revision không ghi đè bản mới; món lỗi rollback toàn bộ',async()=>{
 const before=await read();await request('/meal-plans','POST',{recipeId:recipes[3],plannedDate:day,meal:'BREAKFAST',servings:1});
 assert.equal((await request('/meal-plans/day','PUT',{date:day,revision:before.revision,plans:[]})).status,409);
 const current=await read();const invalid=[...current.plans, {recipeId:2147483647,meal:'SNACK',servings:1}];
 assert.equal((await request('/meal-plans/day','PUT',{date:day,revision:current.revision,plans:invalid})).status,404);assert.equal((await read()).revision,current.revision);
});
test('Chặn trùng món trong cùng bữa, IDOR và dữ liệu sai; cho xóa sạch một ngày',async()=>{
 const current=await read();const payload={date:day,revision:current.revision};
 assert.equal((await request('/meal-plans/day','PUT',{...payload,plans:[entry(0),entry(0)]})).status,400);
 assert.equal((await request('/meal-plans/day','PUT',{...payload,plans:[{...entry(0),meal:'MIDNIGHT'}]})).status,400);
 assert.equal((await request('/meal-plans/day','PUT',{...payload,plans:[entry(0,'LUNCH',0)]})).status,400);
 assert.equal((await request('/meal-plans/day','PUT',{...payload,plans:[{...entry(0),id:current.plans[0].id}]},1)).status,404);
 assert.equal((await read(day,1)).plans.length,0);
 assert.equal((await request('/meal-plans/day?date=2097-02-30')).status,400);
 assert.equal((await request('/meal-plans/day','PUT',{date:day,plans:[]})).status,400);
 assert.equal((await request('/meal-plans/day','PUT',{...payload,plans:[]})).status,200);assert.equal((await read()).plans.length,0);
});
test('Phân loại món lọc đúng cho kho, gợi ý, yêu thích, Admin và chi tiết',async()=>{
 const types=await request('/dish-types');assert.equal(types.body.dishTypes.length,9);
 for(const route of['/recipes','/recipes/recommendations']){const result=await request(`${route}?search=${prefix}&regionIds=all&dishType=SOUP`);assert.equal(result.status,200);assert.deepEqual(result.body.recipes.map(item=>item.id),[recipes[2]]);assert.equal(result.body.recipes[0].dishType,'SOUP');}
 await request('/favorites/'+recipes[3],'POST');assert.equal((await request('/favorites?dishType=DESSERT')).body.recipes[0].dishType,'DESSERT');
 assert.equal((await request('/recipes?dishType=invalid')).status,400);
 assert.equal((await request(`/admin/recipes?search=${prefix}&dishType=SAVORY`,'GET',undefined,2,adminBase)).body.recipes.length,2);
 assert.equal((await request('/recipes/'+recipes[2])).body.recipe.dishType,'SOUP');
 assert.equal((await request('/admin/recipes/'+recipes[2],'PUT',{dishType:'SALAD'},2,adminBase)).status,200);assert.equal((await request('/recipes/'+recipes[2])).body.recipe.dishType,'SALAD');
 assert.equal((await request('/admin/recipes/'+recipes[2],'PUT',{dishType:'UNKNOWN'},2,adminBase)).status,400);
});
test('Phân loại mặc định hiểu tên món Việt và ưu tiên tráng miệng/khai vị đúng nhóm',()=>{
 const {infer}=require('../src/modules/catalog/dishTypes');for(const [name,type]of[['Gà kho nước mắm','SAVORY'],['Canh rau ngót','SOUP'],['Súp cà rốt','SOUP'],['Rau muống luộc','VEGETABLE'],['Gỏi gà rau củ','SALAD'],['Cơm chiên','STAPLE'],['Gỏi cuốn','SNACK'],['Trái cây trộn','DESSERT'],['Fruit salad','DESSERT'],['Sinh tố xoài','DRINK'],['Món mới chưa rõ','OTHER']])assert.equal(infer(name),type,name);
});
