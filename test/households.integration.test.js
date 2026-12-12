const {before,after,test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const bcrypt=require('bcrypt'),jwt=require('jsonwebtoken');
const app=require('../server'),pool=require('../src/config/database');
const prefix=`family-${randomUUID()}`,users=[],tokens=[];
let server,base,ingredient,region,recipe;
const password='Family-test-123';
const request=async(url,method='GET',data,as=0)=>{const response=await fetch(base+'/api'+url,{method,headers:{Authorization:`Bearer ${tokens[as]}`,...(data===undefined?{}:{'Content-Type':'application/json'})},...(data===undefined?{}:{body:JSON.stringify(data)})});return {status:response.status,body:await response.json()};};
const create=async()=>{const result=await request('/households','POST',{name:prefix});assert.equal(result.status,201);return result.body.household.id;};
const invite=async(group)=>{const result=await request(`/households/${group}/invite`,'POST',{});assert.equal(result.status,200);return result.body.inviteCode;};
before(async()=>{
 const hash=await bcrypt.hash(password,4);
 for(let n=0;n<3;n++){users.push((await pool.query('INSERT INTO users(email,password_hash,full_name) VALUES($1,$2,$3) RETURNING id',[`${prefix}-${n}@example.com`,hash,`${prefix}-${n}`])).rows[0].id);tokens.push(jwt.sign({userId:users[n]},process.env.JWT_ACCESS_SECRET,{expiresIn:'10m'}));}
 ingredient=(await pool.query('INSERT INTO ingredients(name) VALUES($1) RETURNING id',[prefix])).rows[0].id;
 region=(await pool.query('INSERT INTO regions(name) VALUES($1) RETURNING id',[prefix])).rows[0].id;
 recipe=(await pool.query("INSERT INTO recipes(slug,name,region_id,source_url) VALUES($1,$1,$2,'https://example.com') RETURNING id",[prefix,region])).rows[0].id;
 server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));try{
 for(const user of users)await pool.query('DELETE FROM rate_limit_buckets WHERE key=$1',[createHash('sha256').update(`household-join:${user}`).digest('hex')]);
  // Remove only this fixture's stock before deleting its catalog ingredient.
  // The base fridge schema does not cascade stock when a user row is deleted.
  if(ingredient)await pool.query('DELETE FROM user_ingredients WHERE ingredient_id=$1',[ingredient]);
  await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);if(recipe)await pool.query('DELETE FROM recipes WHERE id=$1',[recipe]);if(ingredient)await pool.query('DELETE FROM ingredients WHERE id=$1',[ingredient]);if(region)await pool.query('DELETE FROM regions WHERE id=$1',[region]);
 }finally{await pool.end();}});
test('Gia đình: danh sách riêng, mã mời hash, quyền chủ và tham gia lặp',async()=>{
 const group=await create();assert.ok((await request('/households')).body.households.some(value=>value.id===group));
 assert.equal((await request(`/households/${group}`,'GET',undefined,1)).status,404);
 const code=await invite(group);assert.match(code,/^[a-f0-9]{24}$/);
 const stored=(await pool.query('SELECT invite_hash FROM households WHERE id=$1',[group])).rows[0].invite_hash;assert.notEqual(stored,code);assert.equal(stored,createHash('sha256').update(code).digest('hex'));
 assert.equal((await request('/households/join','POST',{inviteCode:code},1)).status,200);
 assert.equal((await request('/households/join','POST',{inviteCode:code},1)).status,200);
 const detail=await request(`/households/${group}`,'GET',undefined,1);assert.equal(detail.body.members.length,2);assert.equal(detail.body.members[0].email,undefined);assert.equal(detail.body.household.inviteHash,undefined);
 assert.equal((await request(`/households/${group}/invite`,'POST',{},1)).status,403);
 assert.equal((await request(`/households/${group}`,'PATCH',{name:'Đổi trái phép'},1)).status,403);
 assert.equal((await request(`/households/${group}`,'DELETE',undefined,1)).status,403);
 assert.equal((await request(`/households/${group}/members/${users[0]}`,'DELETE',undefined,0)).status,409);
});
test('Thu hồi/hết hạn mã mời và chuyển quyền có hiệu lực ngay',async()=>{
 const group=await create(),old=await invite(group);const code=await invite(group);
 assert.equal((await request('/households/join','POST',{inviteCode:old},1)).status,404);
 await request('/households/join','POST',{inviteCode:code},1);
 assert.equal((await request(`/households/${group}/transfer`,'POST',{userId:users[2]})).status,400);
 assert.equal((await request(`/households/${group}/transfer`,'POST',{userId:users[1]})).status,200);
 assert.equal((await request('/households/join','POST',{inviteCode:code},2)).status,404);
 assert.equal((await request(`/households/${group}/invite`,'POST',{})).status,403);
 assert.equal((await request(`/households/${group}/members/${users[0]}`,'DELETE')).status,200);
 assert.equal((await request(`/households/${group}/fridge`)).status,404);
 const fresh=(await request(`/households/${group}/invite`,'POST',{},1)).body.inviteCode;
 await pool.query("UPDATE households SET invite_expires_at=NOW()-INTERVAL '1 second' WHERE id=$1",[group]);
 assert.equal((await request('/households/join','POST',{inviteCode:fresh},2)).status,404);
 assert.equal((await request(`/households/${group}/invite`,'DELETE',undefined,1)).status,200);
 assert.equal((await request(`/households/${group}`,'DELETE',undefined,1)).status,200);
});
test('Tủ chung: số lẻ, hạn dùng, tách tủ cá nhân và chặn IDOR sau khi xóa thành viên',async()=>{
 const group=await create(),code=await invite(group);await request('/households/join','POST',{inviteCode:code},1);
 const before=(await pool.query('SELECT COUNT(*)::int AS n FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0].n;
 assert.equal((await request(`/households/${group}/fridge`,'POST',{ingredientId:ingredient,quantity:0.5,unit:'kg',expiresAt:null},1)).status,201);
 let result=await request(`/households/${group}/fridge`);const batch=result.body.ingredients[0];assert.equal(batch.quantity,0.5);assert.equal(batch.expiry_status,'NO_EXPIRY');
 assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0].n,before);
 assert.equal((await request(`/households/${group}/fridge/${batch.id}`,'PUT',{quantity:0.25,unit:'kg',expiresAt:'2026-02-30'},1)).status,400);
 assert.equal((await request(`/households/${group}/fridge/${batch.id}`,'PUT',{quantity:0.25,unit:'kg',expiresAt:null},1)).status,200);
 const other=await create();assert.equal((await request(`/households/${other}/fridge/${batch.id}`,'DELETE')).status,404);
 assert.equal((await request(`/households/${group}/fridge`,'GET',undefined,2)).status,404);
 assert.equal((await request(`/households/${group}/members/${users[1]}`,'DELETE')).status,200);
 assert.equal((await request(`/households/${group}/fridge/${batch.id}`,'DELETE',undefined,1)).status,404);
 assert.equal((await request(`/households/${group}/fridge/${batch.id}`,'DELETE')).status,200);
});
test('Chuyển nhiều mục: rollback toàn bộ khi có mục người khác; gửi đồng thời không trùng lô',async()=>{
 const item=async(as,q)=>(await request('/shopping-list/items','POST',{ingredientId:ingredient,quantity:q,unit:'kg'},as)).body.item;
 const a=await item(0,0.5),b=await item(0,0.25),foreign=await item(1,1);
 assert.equal((await request('/shopping-list/move-to-fridge','POST',{items:[{id:a.id},{id:foreign.id}]})).status,404);
 assert.equal((await pool.query('SELECT moved_at FROM shopping_items WHERE id=$1',[a.id])).rows[0].moved_at,null);
 const data={items:[{id:a.id,quantity:0.45,expiresAt:'2099-01-01'},{id:b.id,expiresAt:null}]};
 const results=await Promise.all([request('/shopping-list/move-to-fridge','POST',data),request('/shopping-list/move-to-fridge','POST',data)]);assert.deepEqual(results.map(value=>value.status),[200,200]);
 assert.deepEqual(results[0].body.items.map(value=>value.fridgeItemId),results[1].body.items.map(value=>value.fridgeItemId));assert.equal(results[0].body.items[0].quantity,0.45);
 assert.equal((await request('/shopping-list/move-to-fridge','POST',{items:[{id:a.id},{id:a.id}]})).status,400);
 assert.equal((await request('/shopping-list/move-to-fridge','POST',{items:[]})).status,400);
});
test('Đọc đánh giá riêng để sửa giữ nguyên nội dung, kể cả đánh giá bị ẩn',async()=>{
 assert.equal((await request(`/recipes/${recipe}/my-review`)).body.review,null);
 await request(`/recipes/${recipe}/my-review`,'PUT',{rating:3,comment:'Nội dung cần giữ lại'});
 await pool.query('UPDATE recipe_reviews SET visible=false WHERE recipe_id=$1',[recipe]);
 const own=(await request(`/recipes/${recipe}/my-review`)).body.review;assert.equal(own.rating,3);assert.equal(own.comment,'Nội dung cần giữ lại');assert.equal(own.visible,false);
 assert.equal((await request(`/recipes/${recipe}/my-review`,'GET',undefined,1)).body.review,null);
 assert.equal((await request(`/recipes/${recipe}/reviews`)).body.reviews.length,0);
});
test('Xóa tài khoản phải xử lý gia đình đang sở hữu trước',async()=>{
 const group=(await request('/households','POST',{name:prefix},2)).body.household.id;
 assert.equal((await request('/settings/delete-account','DELETE',{password},2)).status,409);
 assert.equal((await pool.query('SELECT status FROM users WHERE id=$1',[users[2]])).rows[0].status,'ACTIVE');
 assert.equal((await request(`/households/${group}`,'DELETE',undefined,2)).status,200);
 assert.equal((await request('/settings/delete-account','DELETE',{password},2)).status,200);
});
