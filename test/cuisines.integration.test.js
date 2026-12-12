const {before,after,test}=require('node:test');
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),jwt=require('jsonwebtoken');
const pool=require('../src/config/database'),app=require('../server'),admin=require('../admin-server');
const prefix='cuisine-'+randomUUID(),users=[],tokens=[],recipes=[],ingredients=[];let server,adminServer,base,adminBase,region,today;
const request=async(path,method='GET',data,as=0,root=base,headers={})=>{const r=await fetch(root+'/api'+path,{method,headers:{Authorization:'Bearer '+tokens[as],...headers,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});return{status:r.status,body:await r.json()};};
const quote=async(cuisine,plans=[])=>(await request('/meal-plans/preview','POST',{date:today,meal:'LUNCH',plans,search:prefix,cuisine,limit:100}));
before(async()=>{
 for(let i=0;i<2;i++){users.push((await pool.query("INSERT INTO users(email,password_hash,role) VALUES($1,'unused',$2) RETURNING id",[`${prefix}-${i}@example.com`,i?'ADMIN':'USER'])).rows[0].id);tokens.push(jwt.sign({userId:users[i]},process.env.JWT_ACCESS_SECRET,{expiresIn:'15m'}));}
 region=(await pool.query('INSERT INTO regions(name) VALUES($1) RETURNING id',[prefix])).rows[0].id;
 for(let i=0;i<2;i++)ingredients.push((await pool.query('INSERT INTO ingredients(name) VALUES($1) RETURNING id',[prefix+'-'+i])).rows[0].id);
 for(const [i,cuisine]of['VIETNAMESE','INTERNATIONAL','VIETNAMESE'].entries()){const recipe=(await pool.query("INSERT INTO recipes(slug,name,region_id,cuisine,source_url) VALUES($1,$1,$2,$3,'https://example.com/guide') RETURNING id",[prefix+'-'+i,region,cuisine])).rows[0].id;recipes.push(recipe);await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit) VALUES($1,$2,400,'g')",[recipe,ingredients[0]]);}
 await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit,measure_text) VALUES($1,$2,NULL,'g','Tiêu đen: nêm theo khẩu vị')",[recipes[2],ingredients[1]]);
 today=(await pool.query('SELECT CURRENT_DATE::text AS day')).rows[0].day;server=app.listen(0,'127.0.0.1');adminServer=admin.listen(0,'127.0.0.1');await Promise.all([server,adminServer].map(s=>new Promise(resolve=>s.once('listening',resolve))));base='http://127.0.0.1:'+server.address().port;adminBase='http://127.0.0.1:'+adminServer.address().port;
});
after(async()=>{for(const s of[server,adminServer])if(s)await new Promise(resolve=>s.close(resolve));try{await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);await pool.query('DELETE FROM recipes WHERE id=ANY($1::int[])',[recipes]);await pool.query('DELETE FROM ingredients WHERE id=ANY($1::int[])',[ingredients]);if(region)await pool.query('DELETE FROM regions WHERE id=$1',[region]);}finally{await pool.end();}});
test('Món Việt / nước ngoài lọc độc lập vùng miền, loại món, gợi ý và yêu thích',async()=>{
 for(const route of['/recipes','/recipes/recommendations'])for(const cuisine of['VIETNAMESE','INTERNATIONAL']){const result=await request(`${route}?search=${prefix}&regionIds=all&cuisine=${cuisine}`);assert.equal(result.status,200);assert.equal(result.body.recipes.length,cuisine==='VIETNAMESE'?2:1);assert.ok(result.body.recipes.every(r=>r.cuisine===cuisine));}
 await request('/favorites/'+recipes[0],'POST');await request('/favorites/'+recipes[1],'POST');assert.equal((await request('/favorites?search='+prefix+'&cuisine=INTERNATIONAL')).body.recipes.length,1);
 assert.equal((await request('/recipes?cuisine=INVALID')).status,400);assert.equal((await request('/recipes?search='+prefix+'&cuisine=ALL')).body.recipes.length,3);
});
test('Preview lọc kho món nhưng vẫn giữ chỗ món thuộc mục khác',async()=>{
 await pool.query("INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit) VALUES($1,$2,500,'g')",[users[0],ingredients[0]]);
 const result=await quote('VIETNAMESE',[{recipeId:recipes[1],meal:'LUNCH',servings:1}]);assert.equal(result.status,200);assert.ok(result.body.recipes.every(r=>r.cuisine==='VIETNAMESE'));assert.equal(result.body.recipes.find(r=>r.id===recipes[0]).quantityMatchPercentage,25);assert.ok(result.body.reservationNeeds.some(n=>n.recipeId===recipes[1]&&n.reservedQuantity===400));
 assert.equal((await quote('INVALID')).status,400);
});
test('Lượng nguồn chưa rõ không thành 0/1 giả và không được nấu tự động',async()=>{
 const recipe=(await request('/recipes/'+recipes[2])).body.recipe;const unknown=recipe.ingredients.find(i=>i.id===ingredients[1]);assert.equal(unknown.quantity,null);assert.equal(unknown.measureText,'Tiêu đen: nêm theo khẩu vị');assert.equal(recipe.canCook,false);assert.equal(recipe.quantityCheckStatus,'UNSPECIFIED');assert.ok(recipe.missingQuantities.some(n=>n.reason==='UNSPECIFIED'&&n.missingQuantity===null));
 const before=(await pool.query('SELECT SUM(quantity)::float8 AS q FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0].q;
 assert.equal((await request('/cooking-sessions','POST',{recipeId:recipes[2]},0,base,{'Idempotency-Key':randomUUID()})).status,409);
 assert.equal((await pool.query('SELECT SUM(quantity)::float8 AS q FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0].q,before);
 const preview=await quote('VIETNAMESE',[{recipeId:recipes[2],meal:'LUNCH',servings:1}]);assert.ok(preview.body.reservationNeeds.some(n=>n.status==='UNSPECIFIED'&&n.requiredQuantity===null));
});
test('Gom mua bỏ qua lượng không rõ và trả ghi chú thay vì thêm 1 đơn vị',async()=>{
 const result=await request('/shopping-list/from-recipe/'+recipes[2],'POST',{servings:1});assert.equal(result.status,200);assert.ok(result.body.warnings.some(w=>w.ingredientId===ingredients[1]));assert.equal(result.body.items.length,0);
});
test('Admin sửa nhãn ẩm thực mà không làm mất ghi chú/lượng null',async()=>{
 let result=await request('/admin/recipes/'+recipes[2],'PUT',{cuisine:'INTERNATIONAL'},1,adminBase);assert.equal(result.status,200);assert.equal(result.body.recipe.cuisine,'INTERNATIONAL');assert.equal(result.body.recipe.ingredients.find(i=>i.ingredientId===ingredients[1]).quantity,null);
 result=await request('/admin/recipes?search='+prefix+'&cuisine=INTERNATIONAL','GET',undefined,1,adminBase);assert.equal(result.body.recipes.length,2);
 assert.equal((await request('/admin/recipes/'+recipes[2],'PUT',{cuisine:'BAD'},1,adminBase)).status,400);
});
test('Có thể ghi nhận lượng thực tế cho món nguồn chưa ghi đủ lượng',async()=>{
 const batch=(await pool.query('SELECT id FROM user_ingredients WHERE user_id=$1 ORDER BY id LIMIT 1',[users[0]])).rows[0].id;
 const result=await request('/cooking-sessions','POST',{recipeId:recipes[2],consumptions:[{fridgeItemId:batch,quantity:100}]},0,base,{'Idempotency-Key':randomUUID()});assert.equal(result.status,201);assert.equal(result.body.session.consumptions[0].quantity,100);
});
