const {before,beforeEach,after,test}=require('node:test');
const assert=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const jwt=require('jsonwebtoken'),pool=require('../src/config/database'),app=require('../server');
const prefix='holds-'+randomUUID(),users=[],tokens=[],ingredients=[],recipes=[];let server,base,region,today;
const request=async(path,method='GET',data,as=0,headers={})=>{const response=await fetch(base+'/api'+path,{method,headers:{Authorization:`Bearer ${tokens[as]}`,...headers,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});return{status:response.status,body:await response.json()};};
const quote=async(plans=[],day=today,as=0)=>(await request('/meal-plans/preview','POST',{date:day,meal:'LUNCH',plans,search:prefix,limit:100},as));
const plan=(recipeId=recipes[0],meal='LUNCH',servings=1)=>({recipeId,meal,servings});
const stock=async(index,quantity=1,unit='g',days=5,as=0)=>(await pool.query('INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit,expires_at) VALUES($1,$2,$3,$4,CURRENT_DATE+$5::int) RETURNING id',[users[as],ingredients[index],quantity,unit,days])).rows[0].id;
const save=async(plans,day=today)=>{const current=(await request('/meal-plans/day?date='+day)).body;return request('/meal-plans/day','PUT',{date:day,revision:current.revision,plans});};
before(async()=>{
 for(let i=0;i<2;i++){users.push((await pool.query("INSERT INTO users(email,password_hash) VALUES($1,'unused') RETURNING id",[`${prefix}-${i}@example.com`])).rows[0].id);tokens.push(jwt.sign({userId:users[i]},process.env.JWT_ACCESS_SECRET,{expiresIn:'15m'}));}
 region=(await pool.query('INSERT INTO regions(name) VALUES($1) RETURNING id',[prefix])).rows[0].id;
 for(let i=0;i<20;i++)ingredients.push((await pool.query('INSERT INTO ingredients(name) VALUES($1) RETURNING id',[prefix+'-'+i])).rows[0].id);
 for(const [index,name]of['A','B','Mass'].entries()){recipes.push((await pool.query("INSERT INTO recipes(slug,name,region_id,source_url) VALUES($1,$1,$2,'https://example.com') RETURNING id",[prefix+'-'+name,region])).rows[0].id);for(let n=0;n<(index===1?20:1);n++)await pool.query("INSERT INTO recipe_ingredients VALUES($1,$2,$3,'g')",[recipes[index],ingredients[n],index===2?500:1]);}
 today=(await pool.query('SELECT CURRENT_DATE::text AS day')).rows[0].day;server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;
});
beforeEach(async()=>{await pool.query('DELETE FROM meal_plans WHERE user_id=ANY($1::int[])',[users]);await pool.query('DELETE FROM user_ingredients WHERE user_id=ANY($1::int[])',[users]);});
after(async()=>{if(server)await new Promise(r=>server.close(r));try{await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);await pool.query('DELETE FROM recipes WHERE id=ANY($1::int[])',[recipes]);await pool.query('DELETE FROM ingredients WHERE id=ANY($1::int[])',[ingredients]);if(region)await pool.query('DELETE FROM regions WHERE id=$1',[region]);}finally{await pool.end();}});
test('Xếp A 100% trước B 95%; chọn A thì B còn 90%; bỏ A trả lại mà không ghi DB',async()=>{
 for(let i=0;i<19;i++)await stock(i);
 let result=await quote();assert.equal(result.status,200);assert.equal(result.body.recipes[0].id,recipes[0]);assert.equal(result.body.recipes.find(r=>r.id===recipes[1]).matchPercentage,95);
 result=await quote([plan()]);assert.equal(result.body.recipes.find(r=>r.id===recipes[0]).matchPercentage,100);assert.equal(result.body.recipes.find(r=>r.id===recipes[1]).matchPercentage,90);assert.equal(result.body.reservationNeeds[0].status,'RESERVED');
 assert.equal((await quote()).body.recipes.find(r=>r.id===recipes[1]).matchPercentage,95);
 assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM meal_plans WHERE user_id=$1',[users[0]])).rows[0].n,0);assert.equal((await pool.query('SELECT SUM(quantity)::float8 AS q FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0].q,19);
});
test('Giữ chỗ đã lưu hiện trong tủ; xóa thực đơn giải phóng, cách ly user',async()=>{
 const batch=await stock(0,3);const saved=await save([plan()]);assert.equal(saved.status,200);
 let fridge=(await request('/fridge')).body.ingredients.find(item=>item.id===batch);assert.equal(fridge.reservedQuantity,1);assert.equal(fridge.freeQuantity,2);assert.equal(Number(fridge.quantity),3);assert.equal(fridge.reservationStatus,'RESERVED');
 assert.equal((await quote([],today,1)).body.recipes.find(r=>r.id===recipes[0]).matchPercentage,0);
 await save([]);fridge=(await request('/fridge')).body.ingredients.find(item=>item.id===batch);assert.equal(fridge.reservedQuantity,0);assert.equal(fridge.freeQuantity,3);
});
test('FEFO, hết hạn trước ngày nấu không được giữ chỗ; thiếu lượng có nhãn rõ',async()=>{
 const expired=await stock(0,100,'g',-1),soon=await stock(0,1,'g',1),later=await stock(0,1,'g',5);
 const future=new Date(today+'T00:00:00Z');future.setUTCDate(future.getUTCDate()+2);const day=future.toISOString().slice(0,10);
 let result=await quote([plan(recipes[0],'LUNCH',2)],day);assert.equal(result.body.reservationNeeds[0].reservedQuantity,1);assert.equal(result.body.reservationNeeds[0].missingQuantity,1);assert.equal(result.body.reservationNeeds[0].status,'MISSING');
 await save([plan()]);const rows=(await request('/fridge')).body.ingredients;assert.equal(rows.find(row=>row.id===expired).reservedQuantity,0);assert.equal(rows.find(row=>row.id===expired).reservationStatus,'EXPIRED');assert.equal(rows.find(row=>row.id===soon).reservedQuantity,1);assert.equal(rows.find(row=>row.id===later).reservedQuantity,0);
});
test('Quy đổi g/kg đúng theo từng lô; giữ chỗ không dùng nhầm ml',async()=>{
 const kilo=await stock(0,0.7,'kg');await stock(0,900,'ml');await save([plan(recipes[2])]);const item=(await request('/fridge')).body.ingredients.find(row=>row.id===kilo);assert.equal(item.reservedQuantity,0.5);assert.equal(item.freeQuantity,0.2);
 const preview=await quote([plan(recipes[2])]);assert.equal(preview.body.reservationNeeds[0].reservedQuantity,500);assert.equal(preview.body.reservationNeeds[0].unit,'g');
});
test('Nấu từ thực đơn trừ kho một lần và giải phóng đúng phần giữ chỗ',async()=>{
 const batch=await stock(0,2);const saved=(await save([plan(),plan(recipes[0],'DINNER')])).body;const lunch=saved.plans.find(p=>p.meal==='LUNCH'),key=randomUUID();
 const command={recipeId:recipes[0],servings:1,planId:lunch.id};const cooked=await request('/cooking-sessions','POST',command,0,{'Idempotency-Key':key});assert.equal(cooked.status,201);
 assert.equal((await request('/cooking-sessions','POST',command,0,{'Idempotency-Key':key})).body.replayed,true);
 assert.equal((await request('/cooking-sessions','POST',command,0,{'Idempotency-Key':randomUUID()})).status,409);
 const item=(await request('/fridge')).body.ingredients.find(row=>row.id===batch);assert.equal(Number(item.quantity),1);assert.equal(item.reservedQuantity,1);assert.equal(item.freeQuantity,0);
 assert.equal((await request('/meal-plans/shopping-list','POST',{from:today,to:today})).body.items.length,0);
 assert.equal((await request('/meal-plans/day?date='+today)).body.plans.find(p=>p.id===lunch.id).cookingSessionId,cooked.body.session.id);
});
test('Không giữ chỗ cho quá khứ; preview xác thực ngày/bữa/ID và không lặp món',async()=>{
 await stock(0,3);assert.equal((await quote([plan()],'2020-01-01')).body.reservationNeeds.length,0);
 assert.equal((await quote([plan(),plan()])).status,400);assert.equal((await quote([{...plan(),meal:'INVALID'}])).status,400);assert.equal((await quote([],'not-a-date')).status,400);
});
test('Ưu tiên món đã lưu trước món mới: giữ chỗ trong bản xem trước giống sau lưu',async()=>{
 await stock(0,500);const saved=(await save([plan(recipes[2])])).body;
 const draft=[...saved.plans,plan(recipes[0])];const before=(await quote(draft)).body.reservationNeeds;
 assert.equal(before.find(item=>item.recipeId===recipes[2]).reservedQuantity,500);assert.equal(before.find(item=>item.recipeId===recipes[0]).reservedQuantity,0);
 await save(draft);const current=(await request('/meal-plans/day?date='+today)).body;
 const after=(await quote(current.plans)).body.reservationNeeds;
 assert.deepEqual(after.map(item=>[item.recipeId,item.reservedQuantity]),before.map(item=>[item.recipeId,item.reservedQuantity]));
});
