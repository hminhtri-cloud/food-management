const {before,after,test}=require('node:test');
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto'),jwt=require('jsonwebtoken');
const pool=require('../src/config/database'),app=require('../server');
const {addDays}=require('../src/modules/planning/randomPlanController');
const prefix='simple-'+randomUUID(),users=[],ingredients=[],recipes=[];
let server,base,today,fruit,staple,dish;
const api=async(user,path,method='GET',body,key)=>{
 const response=await fetch(base+path,{method,headers:{Authorization:'Bearer '+user.token,...(body?{'Content-Type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},body:body?JSON.stringify(body):undefined});
 return{status:response.status,data:await response.json()};
};
async function user(pantry=false){
 const row=(await pool.query("INSERT INTO users(email,password_hash,role) VALUES($1,'unused-test-hash','USER') RETURNING id",[`${prefix}-${users.length}@example.invalid`])).rows[0];
 users.push(row.id);await pool.query('INSERT INTO user_preferences(user_id,pantry_enabled) VALUES($1,$2)',[row.id,pantry]);
 return{id:row.id,token:jwt.sign({userId:row.id},process.env.JWT_ACCESS_SECRET,{expiresIn:'5m'})};
}
before(async()=>{
 today=(await pool.query('SELECT CURRENT_DATE::text AS day')).rows[0].day;
 for(const [name,pantry] of [['fruit',false],['staple',true]]){
  const row=(await pool.query("INSERT INTO ingredients(name,default_unit,is_pantry_staple,display_group,selection_tip) VALUES($1,'kg',$2,'FRUIT','Chọn quả không dập') RETURNING id",[prefix+'-'+name,pantry])).rows[0];ingredients.push(row.id);
 }
 [fruit,staple]=ingredients;
 const region=(await pool.query('SELECT id FROM regions ORDER BY id LIMIT 1')).rows[0].id;
 for(const ingredient of ingredients){
  const recipe=(await pool.query("INSERT INTO recipes(slug,name,region_id,dish_type,source_url) VALUES($1,$2,$3,'SAVORY','https://example.com/test') RETURNING id",[prefix+'-'+ingredient,prefix+'-'+ingredient,region])).rows[0];recipes.push(recipe.id);
  await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit) VALUES($1,$2,2,'kg')",[recipe.id,ingredient]);
 }
 dish=recipes[0];server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{
 if(server)await new Promise(r=>server.close(r));
 try{
  await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);
  await pool.query('DELETE FROM recipes WHERE id=ANY($1::int[])',[recipes]);
  await pool.query('DELETE FROM ingredients WHERE id=ANY($1::int[])',[ingredients]);
 }finally{await pool.end();}
});
test('Composer API: all Android day/random routes exist and require authentication',async()=>{
 const health=await (await fetch(base+'/api/health')).json();
 for(const capability of ['day-plans-v1','random-plans-v1','ingredient-defaults-v1'])assert.ok(health.capabilities.includes(capability),capability);
 for(const [method,path] of [['GET','/api/meal-plans/day?date='+today],['PUT','/api/meal-plans/day'],['POST','/api/meal-plans/preview'],['POST','/api/meal-plans/generate'],['POST','/api/meal-plans/generate/confirm']]){
  const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:method==='GET'?undefined:'{}'});
  assert.equal(response.status,401,method+' '+path+' must not be a missing route');
 }
});
test('Simple: omitted/empty units use catalog default, idempotent import preserves the resolved unit',async()=>{
 const u=await user(),key=randomUUID();
 const body={items:[{ingredientId:fruit,quantity:3,unit:''}]};
 const first=await api(u,'/api/ai/import','POST',body,key);assert.equal(first.status,201);assert.equal(first.data.ingredients[0].unit,'kg');
 await pool.query("UPDATE ingredients SET default_unit='g' WHERE id=$1",[fruit]);
 const replay=await api(u,'/api/ai/import','POST',body,key);assert.equal(replay.status,200);assert.equal(replay.data.ingredients[0].unit,'kg');
 assert.equal(replay.data.ingredients[0].id,first.data.ingredients[0].id);
 await pool.query("UPDATE ingredients SET default_unit='kg' WHERE id=$1",[fruit]);
 const manual=await api(u,'/api/fridge','POST',{ingredientId:fruit,quantity:1});assert.equal(manual.status,201);assert.equal(manual.data.ingredient.unit,'kg');
 const shopping=await api(u,'/api/shopping-list/items','POST',{ingredientId:fruit,quantity:1,unit:''});assert.equal(shopping.status,201);assert.equal(shopping.data.item.unit,'kg');
});
test('Simple: empty lots disappear by default; category and selection tips remain available',async()=>{
 const u=await user();
 await pool.query("INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit) VALUES($1,$2,0,'kg')",[u.id,fruit]);
 const active=await api(u,'/api/fridge');assert.equal(active.status,200);assert.equal(active.data.ingredients.length,0);
 const history=await api(u,'/api/fridge?includeEmpty=true');assert.equal(history.data.ingredients.length,1);
 const found=(await api(u,'/api/ingredients?search='+encodeURIComponent(prefix+'-fruit'))).data.ingredients[0];
 assert.equal(found.default_unit,'kg');assert.equal(found.display_group,'FRUIT');assert.equal(found.selection_tip,'Chọn quả không dập');
});
test('Simple: pantry assumption has no fake stock, skips shopping and can be switched off',async()=>{
 const u=await user(true),recipe=recipes[1];
 assert.equal((await api(u,`/api/recipes/${recipe}`)).data.recipe.canCook,true);
 const shopping=await api(u,`/api/shopping-list/from-recipe/${recipe}`,'POST',{});assert.equal(shopping.data.items.length,0);
 const cooked=await api(u,'/api/cooking-sessions','POST',{recipeId:recipe},randomUUID());assert.equal(cooked.status,201);assert.equal(cooked.data.session.consumptions.length,0);
 assert.equal((await api(u,'/api/fridge')).data.ingredients.length,0);
 assert.equal((await api(u,'/api/pantry-settings','PUT',{pantryEnabled:false})).status,200);
 assert.equal((await api(u,`/api/recipes/${recipe}`)).data.recipe.canCook,false);
 const needed=await api(u,`/api/shopping-list/from-recipe/${recipe}`,'POST',{});assert.equal(needed.data.items.length,1);
});
test('Cooking: allowMissing records partial/empty stock without negative quantities, expired use or duplicate retries',async()=>{
 const u=await user(false);
 assert.equal((await api(u,'/api/cooking-sessions','POST',{recipeId:dish},randomUUID())).status,409);
 const fresh=await api(u,'/api/fridge','POST',{ingredientId:fruit,quantity:0.5,unit:'kg'});
 const expired=(await pool.query("INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit,expires_at) VALUES($1,$2,9,'kg',CURRENT_DATE-1) RETURNING id",[u.id,fruit])).rows[0].id;
 const command={recipeId:dish,allowMissing:true},key=randomUUID();
 const cooked=await api(u,'/api/cooking-sessions','POST',command,key);assert.equal(cooked.status,201);
 assert.equal(cooked.data.session.consumptions.length,1);assert.equal(cooked.data.session.consumptions[0].quantity,0.5);
 const replay=await api(u,'/api/cooking-sessions','POST',command,key);assert.equal(replay.status,200);assert.equal(replay.data.session.id,cooked.data.session.id);
 assert.equal(Number((await pool.query('SELECT quantity FROM user_ingredients WHERE id=$1',[fresh.data.ingredient.id])).rows[0].quantity),0);
 assert.equal(Number((await pool.query('SELECT quantity FROM user_ingredients WHERE id=$1',[expired])).rows[0].quantity),9);
 const empty=await api(u,'/api/cooking-sessions','POST',{recipeId:dish,allowMissing:true,consumptions:[]},randomUUID());assert.equal(empty.status,201);assert.deepEqual(empty.data.session.consumptions,[]);
});
test('Cooking: missing plan stock can still be cooked; unknown source amounts never invent consumption',async()=>{
 const u=await user(false),plan=await api(u,'/api/meal-plans','POST',{recipeId:dish,plannedDate:addDays(today,1),meal:'DINNER',servings:1});
 assert.equal(plan.status,201);
 const cooked=await api(u,'/api/cooking-sessions','POST',{recipeId:dish,planId:plan.data.plan.id,allowMissing:true},randomUUID());
 assert.equal(cooked.status,201);assert.deepEqual(cooked.data.session.consumptions,[]);
 assert.ok((await api(u,'/api/meal-plans/day?date='+addDays(today,1))).data.plans[0].cookingSessionId);
 await pool.query("UPDATE recipe_ingredients SET quantity=NULL,measure_text='Theo khẩu vị, nguồn chưa ghi lượng' WHERE recipe_id=$1",[dish]);
 try{assert.equal((await api(u,'/api/cooking-sessions','POST',{recipeId:dish,allowMissing:true},randomUUID())).status,201);}
 finally{await pool.query('UPDATE recipe_ingredients SET quantity=2,measure_text=NULL WHERE recipe_id=$1',[dish]);}
});
test('Pantry seed covers Vietnamese and English white sugar and basic seasoning aliases',()=>{
 const {staples}=require('../scripts/seed-simple-experience.cjs'),{normalize}=require('../src/modules/ai/geminiService');
 for(const name of ['Đường trắng','Đường cát trắng','White Sugar','Granulated Sugar','Garlic','Nước mắm'])assert.ok(staples.has(normalize(name)),name);
 for(const name of ['Khoai lang','Chicken','Táo'])assert.equal(staples.has(normalize(name)),false,name);
});
test('Simple: seven-day random preview writes nothing; confirmation and shopping are atomic and idempotent',async()=>{
 const u=await user(true),start=addDays(today,30);
 const preview=await api(u,'/api/meal-plans/generate','POST',{startDate:start,days:7,meals:['BREAKFAST','LUNCH','DINNER'],mode:'ANY',includeDessert:true,servings:1});
 assert.equal(preview.status,200);assert.equal(preview.data.days.length,7);assert.ok(preview.data.days.every(d=>d.plans.length>0));
 assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM meal_plans WHERE user_id=$1',[u.id])).rows[0].n,0);
 const body={days:preview.data.days,mode:'ANY'},key=randomUUID();
 const results=await Promise.all([api(u,'/api/meal-plans/generate/confirm','POST',body,key),api(u,'/api/meal-plans/generate/confirm','POST',body,key)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);
 const expected=preview.data.days.reduce((sum,d)=>sum+d.plans.length,0);
 assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM meal_plans WHERE user_id=$1',[u.id])).rows[0].n,expected);
 const count=(await pool.query('SELECT COUNT(*)::int AS n FROM shopping_items WHERE user_id=$1',[u.id])).rows[0].n;
 const replay=await api(u,'/api/meal-plans/generate/confirm','POST',body,key);assert.equal(replay.status,200);
 assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM shopping_items WHERE user_id=$1',[u.id])).rows[0].n,count);
 assert.equal((await api(u,'/api/fridge')).data.ingredients.length,0);
});
test('Simple: fridge-based random planner never reuses the same stock across days',async()=>{
 const u=await user(false),start=addDays(today,60);
 await pool.query("INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit) VALUES($1,$2,4,'kg')",[u.id,fruit]);
 const preview=await api(u,'/api/meal-plans/generate','POST',{startDate:start,days:3,meals:['LUNCH'],mode:'FRIDGE',includeDessert:false});
 assert.equal(preview.status,200);
 const plans=preview.data.days.flatMap(d=>d.plans);assert.equal(plans.length,2);assert.ok(plans.every(p=>p.recipeId===dish));
 const result=await api(u,'/api/meal-plans/generate/confirm','POST',{days:preview.data.days,mode:'FRIDGE'},randomUUID());assert.equal(result.status,201);assert.equal(result.data.shopping.items.length,0);
 assert.equal((await api(u,'/api/fridge')).data.ingredients[0].quantity,'4.00');
});
test('Simple: stale random preview rolls back all days and cannot overwrite existing plans',async()=>{
 const u=await user(true),start=addDays(today,80);
 const preview=await api(u,'/api/meal-plans/generate','POST',{startDate:start,days:2,meals:['DINNER'],mode:'ANY'});
 assert.equal(preview.status,200);
 await pool.query("INSERT INTO meal_plans(user_id,recipe_id,recipe_name,planned_date,meal,servings) VALUES($1,$2,'Existing',$3,'DINNER',1)",[u.id,dish,addDays(start,1)]);
 const result=await api(u,'/api/meal-plans/generate/confirm','POST',{days:preview.data.days,mode:'ANY'},randomUUID());assert.equal(result.status,409);
 assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM meal_plans WHERE user_id=$1',[u.id])).rows[0].n,1);
 assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM shopping_items WHERE user_id=$1',[u.id])).rows[0].n,0);
});
test('Simple: cooking frequency is user-scoped and random settings reject unsafe ranges',async()=>{
 const a=await user(true),b=await user(true);
 await api(a,'/api/cooking-sessions','POST',{recipeId:recipes[1]},randomUUID());
 assert.equal((await api(a,`/api/recipes/${recipes[1]}`)).data.recipe.cookedCount,1);
 assert.equal((await api(b,`/api/recipes/${recipes[1]}`)).data.recipe.cookedCount,0);
 for(const body of [
  {startDate:today,days:0,meals:['LUNCH'],mode:'ANY'},
  {startDate:today,days:15,meals:['LUNCH'],mode:'ANY'},
  {startDate:today,days:1,meals:['LUNCH','LUNCH'],mode:'ANY'},
  {startDate:today,days:1,meals:['LUNCH'],mode:'UNKNOWN'},
 ])assert.equal((await api(a,'/api/meal-plans/generate','POST',body)).status,400);
});
test('Random customization: cuisine/region/favorites/history filters and precise meal counts are strict',async()=>{
 const u=await user(true),other=await user(true),region=(await pool.query('SELECT region_id FROM recipes WHERE id=$1',[dish])).rows[0].region_id;
 const own=[];
 for(const [type,cuisine] of [['SAVORY','INTERNATIONAL'],['SAVORY','INTERNATIONAL'],['SOUP','INTERNATIONAL'],['DESSERT','INTERNATIONAL']]){
  const key=prefix+'-custom-'+recipes.length;
  const row=(await pool.query("INSERT INTO recipes(slug,name,region_id,dish_type,cuisine,source_url) VALUES($1,$1,$2,$3,$4,'https://example.invalid/test') RETURNING id",[key,region,type,cuisine])).rows[0];recipes.push(row.id);own.push(row.id);
  await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit) VALUES($1,$2,1,'kg')",[row.id,staple]);
  await pool.query('INSERT INTO favorites(user_id,recipe_id) VALUES($1,$2)',[u.id,row.id]);
 }
 const command={startDate:addDays(today,100),days:2,meals:['BREAKFAST','DINNER'],mode:'ANY',cuisine:'INTERNATIONAL',regionIds:[region],source:'FAVORITES',mealCourses:{BREAKFAST:{DESSERT:1},DINNER:{SAVORY:2,SOUP:1,DESSERT:1}}};
 const result=await api(u,'/api/meal-plans/generate','POST',command);assert.equal(result.status,200);
 for(const day of result.data.days){assert.equal(day.plans.length,5);assert.equal(day.plans.filter(p=>p.meal==='DINNER'&&p.dishType==='SAVORY').length,2);assert.ok(day.plans.every(p=>own.includes(p.recipeId)));}
 assert.equal((await api(other,'/api/meal-plans/generate','POST',command)).status,422);
 assert.equal((await api(u,'/api/meal-plans/generate','POST',{...command,source:'COOKED'})).status,422);
 await api(u,'/api/cooking-sessions','POST',{recipeId:own[0],allowMissing:true},randomUUID());
 const history=await api(u,'/api/meal-plans/generate','POST',{...command,source:'COOKED',meals:['DINNER'],mealCourses:{DINNER:{SAVORY:1}}});
 assert.equal(history.status,200);assert.ok(history.data.days.every(d=>d.plans[0].recipeId===own[0]));
});
test('Random reroll excludes prior dishes, preserves neighboring preview reservations and writes nothing',async()=>{
 const u=await user(false),region=(await pool.query('SELECT region_id FROM recipes WHERE id=$1',[dish])).rows[0].region_id;
 const second=recipes[1];
 await pool.query('INSERT INTO favorites(user_id,recipe_id) VALUES($1,$2),($1,$3)',[u.id,dish,second]);
 await pool.query("INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit) VALUES($1,$2,4,'kg'),($1,$3,4,'kg')",[u.id,fruit,staple]);
 const command={startDate:addDays(today,110),days:1,meals:['DINNER'],mode:'FRIDGE',regionIds:[region],source:'FAVORITES',mealCourses:{DINNER:{SAVORY:1}}};
 const first=await api(u,'/api/meal-plans/generate','POST',command);assert.equal(first.status,200);
 const old=first.data.days[0].plans[0].recipeId;
 const reroll=await api(u,'/api/meal-plans/generate','POST',{...command,excludeRecipeIds:[old]});
 assert.equal(reroll.status,200);assert.notEqual(reroll.data.days[0].plans[0].recipeId,old);
 const blocked=await api(u,'/api/meal-plans/generate','POST',{...command,excludeRecipeIds:[second],previewReservations:[{date:addDays(today,111),recipeId:dish,servings:2}]});
 assert.equal(blocked.status,422);
 assert.equal((await pool.query('SELECT count(*)::int n FROM meal_plans WHERE user_id=$1',[u.id])).rows[0].n,0);
});
test('Clear fridge is account-scoped, snapshot-checked, atomic and replay-safe; later batches survive',async()=>{
 const u=await user(false),other=await user(false);
 const add=async who=>(await api(who,'/api/fridge','POST',{ingredientId:fruit,quantity:1,unit:'kg'})).data.ingredient;
 const a=await add(u),b=await add(u),foreign=await add(other),command={items:[a,b].map(i=>({id:i.id,quantity:1,unit:'kg',expiresAt:null}))};
 await api(u,'/api/fridge/'+b.id,'PUT',{quantity:2});
 assert.equal((await api(u,'/api/fridge/clear','POST',command)).status,409);
 assert.equal((await api(u,'/api/fridge')).data.ingredients.length,2);
 command.items[1].quantity=2;const later=await add(u);
 const clear=await api(u,'/api/fridge/clear','POST',command);assert.equal(clear.status,200);assert.equal(clear.data.removed,2);
 assert.equal((await api(u,'/api/fridge/clear','POST',command)).data.removed,0);
 assert.deepEqual((await api(u,'/api/fridge')).data.ingredients.map(i=>i.id),[later.id]);
 await api(u,'/api/fridge/clear','POST',{items:[{id:foreign.id,quantity:1,unit:'kg',expiresAt:null}]});
 assert.equal((await api(other,'/api/fridge')).data.ingredients[0].id,foreign.id);
 assert.equal((await fetch(base+'/api/fridge/clear',{method:'POST',headers:{'Content-Type':'application/json'},body:'{"items":[]}'})).status,401);
});
