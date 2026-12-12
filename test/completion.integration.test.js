const {before,after,test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const bcrypt=require('bcrypt');
const jwt=require('jsonwebtoken');
const sharp=require('sharp');
const fs=require('node:fs/promises');
const path=require('node:path');
const app=require('../server'),admin=require('../admin-server'),pool=require('../src/config/database');
const media=require('../src/modules/media/mediaService');
const prefix=`done-${randomUUID()}`,users=[],ingredients=[],recipes=[],assets=[];
const testIp=`198.18.${Math.floor(Math.random()*255)}.${Math.floor(Math.random()*254)+1}`;
let tokens,server,adminServer,base,adminBase,category,region,recipeId,today,password='Completion-pass-123',phone;
const request=async(url,method='GET',data,token=tokens[0],host=base,headers={})=>{
 const response=await fetch(host+url,{method,headers:{'X-Forwarded-For':testIp,...(token?{Authorization:`Bearer ${token}`} :{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(data!==undefined?{body:JSON.stringify(data)}:{})});
 return {status:response.status,headers:response.headers,body:await response.json()};
};
const stock=async(amount,unit='kg',days=5,index=0)=>{return(await pool.query(`INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit,expires_at) VALUES($1,$2,$3,$4,CURRENT_DATE+$5::int) RETURNING id`,[users[0],ingredients[index],amount,unit,days])).rows[0].id;};
const sent=[];
before(async()=>{
 const hash=await bcrypt.hash(password,4);phone=`09${String(Date.now()).slice(-8)}`;
 for(let i=0;i<3;i++)users.push((await pool.query('INSERT INTO users(email,phone,password_hash,role) VALUES($1,$2,$3,$4) RETURNING id',[`${prefix}-${i}@example.com`,i===0?phone:null,hash,i===2?'ADMIN':'USER'])).rows[0].id);
 tokens=users.map(userId=>jwt.sign({userId},process.env.JWT_ACCESS_SECRET,{expiresIn:'20m'}));
 category=(await pool.query('INSERT INTO ingredient_categories(name) VALUES($1) RETURNING id',[prefix])).rows[0].id;
 region=(await pool.query('INSERT INTO regions(name) VALUES($1) RETURNING id',[prefix])).rows[0].id;
 for(let i=0;i<2;i++)ingredients.push((await pool.query('INSERT INTO ingredients(name,category_id) VALUES($1,$2) RETURNING id',[`${prefix}-${i}`,category])).rows[0].id);
 recipeId=(await pool.query("INSERT INTO recipes(slug,name,region_id,source_url) VALUES($1,$1,$2,'https://example.com/recipe') RETURNING id",[prefix,region])).rows[0].id;recipes.push(recipeId);
 await pool.query("INSERT INTO recipe_ingredients VALUES($1,$2,500,'g')",[recipeId,ingredients[0]]);
 today=(await pool.query('SELECT CURRENT_DATE::text AS today')).rows[0].today;
 app.locals.otpDelivery=async(message)=>sent.push(message);
 server=app.listen(0,'127.0.0.1');adminServer=admin.listen(0,'127.0.0.1');
 await Promise.all([server,adminServer].map(s=>new Promise(r=>s.once('listening',r))));
 base=`http://127.0.0.1:${server.address().port}`;adminBase=`http://127.0.0.1:${adminServer.address().port}`;
});
after(async()=>{for(const s of[server,adminServer])if(s)await new Promise(r=>s.close(r));delete app.locals.otpDelivery;
 try{for(const value of assets)await fs.unlink(path.join(media.directory,`${value}.webp`)).catch(()=>{});
 await pool.query('DELETE FROM rate_limit_buckets WHERE key=ANY($1::text[])',[['login-ip','register-ip','otp-ip'].map(name=>createHash('sha256').update(`${name}:${testIp}`).digest('hex'))]);
 await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);await pool.query('DELETE FROM recipes WHERE id=ANY($1::int[])',[recipes]);
 await pool.query('DELETE FROM ingredients WHERE id=ANY($1::int[])',[ingredients]);if(category)await pool.query('DELETE FROM ingredient_categories WHERE id=$1',[category]);if(region)await pool.query('DELETE FROM regions WHERE id=$1',[region]);
 }finally{await pool.end();}
});

test('Định lượng g/kg đồng nhất giữa gợi ý và nấu, servings và độ chia lô',async()=>{
 await stock(0.6);
 let result=await request(`/api/recipes/${recipeId}`);assert.equal(result.body.recipe.canCook,true);assert.equal(result.body.recipe.ingredients[0].availableQuantity,600);
 result=await request(`/api/recipes/${recipeId}?servings=2`);assert.equal(result.body.recipe.canCook,false);assert.equal(result.body.recipe.missingQuantities[0].missingQuantity,400);
 result=await request(`/api/recipes/recommendations?search=${prefix}&regionIds=all&canCook=true&servings=2`);assert.equal(result.body.recipes.length,0);
 assert.equal((await request('/api/recipes?servings=0')).status,400);
 const cooked=await request('/api/cooking-sessions','POST',{recipeId},tokens[0],base,{'Idempotency-Key':randomUUID()});assert.equal(cooked.status,201);
 assert.equal((await request(`/api/recipes/${recipeId}`)).body.recipe.canCook,false);
});
test('Điều chỉnh kho chống trừ lặp, cách ly user và thống kê không cộng g với ml',async()=>{
 const batch=await stock(1),key=randomUUID();
 const results=await Promise.all([0,1].map(()=>request(`/api/fridge/${batch}/adjustments`,'POST',{quantity:0.2,reason:'SPOILED'},tokens[0],base,{'Idempotency-Key':key})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);
 assert.equal((await pool.query('SELECT quantity::float8 AS q FROM user_ingredients WHERE id=$1',[batch])).rows[0].q,0.8);
 assert.equal((await request(`/api/fridge/${batch}/adjustments`,'POST',{quantity:0.2,reason:'USED'},tokens[1],base,{'Idempotency-Key':randomUUID()})).status,404);
 assert.equal((await request(`/api/fridge/${batch}/adjustments`,'POST',{quantity:5,reason:'EXPIRED'},tokens[0],base,{'Idempotency-Key':randomUUID()})).status,409);
 const milk=await stock(100,'ml',5,1);
 await request(`/api/fridge/${milk}/adjustments`,'POST',{quantity:20,reason:'OTHER'},tokens[0],base,{'Idempotency-Key':randomUUID()});
 await request(`/api/fridge/${batch}/adjustments`,'POST',{quantity:0.1,reason:'USED'},tokens[0],base,{'Idempotency-Key':randomUUID()});
 const stats=await request('/api/statistics/food-waste');assert.equal(stats.body.discardEvents,2);assert.deepEqual(stats.body.groups.map(g=>[g.unit,g.quantity]).sort(),[['g',200],['ml',20]]);
 assert.equal((await request('/api/fridge/adjustments')).body.pagination.total,3);
});
test('Muỗng chuẩn đổi sang ml, đơn vị đếm không đổi chéo',async()=>{
 const {getUnits,unitInfo,planConsumption}=require('../src/shared/domain/quantityService');
 const units=await getUnits();assert.equal(unitInfo('tbsp',units).factor,15);assert.equal(unitInfo('tsp',units).factor,5);
 const plan=planConsumption([{ingredientId:1,name:'Nước mắm',quantity:15,unit:'ml'}],[{id:1,ingredientId:1,quantity:1,unit:'tbsp',usable:true}],units);
 assert.equal(plan.canCook,true);assert.equal(plan.consumed[0].used,1);
 assert.notEqual(unitInfo('củ',units).group,unitInfo('quả',units).group);
});
test('Thực đơn nhiều bữa không dùng tồn kho hai lần; gọi lại không mua trùng',async()=>{
 await pool.query('DELETE FROM user_ingredients WHERE user_id=$1',[users[0]]);await stock(0.6);
 const plans=[];
 for(const meal of['LUNCH','DINNER']){const result=await request('/api/meal-plans','POST',{recipeId,plannedDate:today,meal});assert.equal(result.status,201);plans.push(result.body.plan.id);}
 assert.equal((await request(`/api/meal-plans/${plans[0]}`,'PATCH',{servings:2},tokens[1])).status,404);
 assert.equal((await request(`/api/meal-plans?from=${today}&to=${today}`)).body.plans.length,2);
 const results=await Promise.all([0,1].map(()=>request('/api/meal-plans/shopping-list','POST',{from:today,to:today})));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,201]);const inserted=results.flatMap(r=>r.body.items);assert.equal(inserted.length,1);assert.equal(inserted[0].quantity,400);assert.equal(inserted[0].unit,'g');
 assert.equal((await request(`/api/meal-plans/${plans[0]}`,'PATCH',{servings:0})).status,400);
 assert.equal((await request(`/api/meal-plans/${plans[0]}`,'DELETE')).status,200);
 assert.equal((await request(`/api/meal-plans/${plans[0]}`,'DELETE')).status,404);
});
test('Review một user/món, Admin ẩn không tự hiện lại khi tác giả sửa',async()=>{
 assert.equal((await request(`/api/recipes/${recipeId}/my-review`,'PUT',{rating:6})).status,400);
 const first=await request(`/api/recipes/${recipeId}/my-review`,'PUT',{rating:4,comment:'Món ngon'});assert.equal(first.status,200);
 const updated=await request(`/api/recipes/${recipeId}/my-review`,'PUT',{rating:5,comment:'<script>chỉ là text</script>'});assert.equal(updated.body.review.id,first.body.review.id);
 assert.equal((await request(`/api/recipes/${recipeId}/reviews`)).body.reviews.length,1);
 assert.equal((await request(`/api/recipes/${recipeId}`)).body.recipe.averageRating,5);
 assert.equal((await request(`/api/admin/reviews/${first.body.review.id}/visibility`,'PATCH',{visible:false},tokens[0],adminBase)).status,403);
 assert.equal((await request(`/api/admin/reviews/${first.body.review.id}/visibility`,'PATCH',{visible:false},tokens[2],adminBase)).status,200);
 await request(`/api/recipes/${recipeId}/my-review`,'PUT',{rating:3,comment:'Đã sửa'});
 assert.equal((await request(`/api/recipes/${recipeId}/reviews`)).body.reviews.length,0);
 assert.equal((await request(`/api/recipes/${recipeId}`)).body.recipe.reviewCount,0);
 assert.equal((await request('/api/admin/reviews?visible=false','GET',undefined,tokens[2],adminBase)).body.reviews.some(r=>r.id===first.body.review.id),true);
 assert.equal((await request(`/api/recipes/${recipeId}/my-review`,'DELETE')).status,200);
});
test('CRUD nhóm nguyên liệu Admin bảo vệ nhóm đang được sử dụng',async()=>{
 const created=await request('/api/admin/ingredient-categories','POST',{name:`${prefix}-new`},tokens[2],adminBase);assert.equal(created.status,201);
 const id=created.body.category.id;try{
 assert.equal((await request(`/api/admin/ingredient-categories/${id}`,'GET',undefined,tokens[2],adminBase)).status,200);
 assert.equal((await request(`/api/admin/ingredient-categories/${id}`,'PUT',{name:`${prefix}-edited`},tokens[2],adminBase)).status,200);
 assert.equal((await request(`/api/admin/ingredient-categories/${category}`,'DELETE',undefined,tokens[2],adminBase)).status,409);
 assert.equal((await request(`/api/admin/ingredient-categories/${id}`,'DELETE',undefined,tokens[2],adminBase)).status,200);
 }finally{await pool.query('DELETE FROM ingredient_categories WHERE id=$1',[id]);}
});
test('Ảnh decode thật, đổi WebP, quyền sở hữu, tham chiếu và xóa ảnh cũ',async()=>{
 const image=await sharp({create:{width:4,height:4,channels:3,background:'red'}}).png().toBuffer();
 const send=async(buffer,token=tokens[0])=>{const form=new FormData();form.append('image',new Blob([buffer],{type:'image/png'}),'test.png');const result=await fetch(base+'/api/uploads/images',{method:'POST',headers:{Authorization:`Bearer ${token}`},body:form});return{status:result.status,body:await result.json()};};
 assert.equal((await send(Buffer.from('not an image'))).status,400);
 const created=await send(image);assert.equal(created.status,201);const asset=created.body.image;assets.push(asset.id);assert.equal(asset.contentType,'image/webp');
 const download=await fetch(base+asset.url);assert.equal(download.status,200);assert.equal((await sharp(Buffer.from(await download.arrayBuffer())).metadata()).format,'webp');
 assert.equal((await request('/api/settings/profile','PUT',{avatarUrl:asset.url},tokens[1])).status,403);
 assert.equal((await request('/api/settings/profile','PUT',{avatarUrl:asset.url})).status,200);
 assert.equal((await request(`/api/uploads/images/${asset.id}`,'DELETE')).status,409);
 assert.equal((await request(`/api/uploads/images/${asset.id}`,'DELETE',undefined,tokens[1])).status,404);
 assert.equal((await request('/api/settings/profile','PUT',{avatarUrl:null})).status,200);
 assert.equal((await request(`/api/uploads/images/${asset.id}`,'DELETE')).status,200);
 assert.equal((await fetch(base+asset.url)).status,404);
 const error=await request('/api/settings/profile','PUT',{avatarUrl:'/uploads/not-valid'});assert.equal(error.status,400);assert.equal(error.body.error.code,'INVALID_INPUT');assert.ok(error.body.error.requestId);
});
test('OTP xác minh: không trả mã, sai tăng attempts, một lần dùng, đổi liên hệ bỏ verified',async()=>{
 const send=await request('/api/auth/verification/request','POST',{channel:'EMAIL'});assert.equal(send.status,200);assert.equal(send.body.otp,undefined);
 const message=sent.at(-1);assert.equal(message.purpose,'VERIFY');assert.equal(message.channel,'EMAIL');
 assert.equal((await request('/api/auth/verification/confirm','POST',{channel:'EMAIL',otp:'000000'})).status,400);
 assert.equal((await pool.query("SELECT attempts FROM contact_otps WHERE user_id=$1 ORDER BY id DESC LIMIT 1",[users[0]])).rows[0].attempts,1);
 assert.equal((await request('/api/auth/verification/confirm','POST',{channel:'EMAIL',otp:message.otp})).status,200);
 assert.equal((await request('/api/auth/verification/confirm','POST',{channel:'EMAIL',otp:message.otp})).status,400);
 assert.ok((await request('/api/settings/profile')).body.user.email_verified_at);
 assert.equal((await request('/api/settings/email','PUT',{email:`${prefix}-changed@example.com`,currentPassword:password})).status,200);
 assert.equal((await request('/api/settings/profile')).body.user.email_verified_at,null);
});
test('Rate limit PostgreSQL chịu request đồng thời và trả Retry-After',async()=>{
 const express=require('express'),{limiter}=require('../src/shared/http/rateLimit'),testApp=express(),name=randomUUID();
 testApp.get('/',limiter({name,limit:2,seconds:60,subject:()=>prefix}),(req,res)=>res.json({ok:true}));const s=testApp.listen(0,'127.0.0.1');await new Promise(r=>s.once('listening',r));
 try{const results=await Promise.all(Array.from({length:8},()=>fetch(`http://127.0.0.1:${s.address().port}/`)));assert.equal(results.filter(r=>r.status===200).length,2);assert.equal(results.filter(r=>r.status===429).length,6);assert.ok(Number(results.find(r=>r.status===429).headers.get('Retry-After'))>0);}
 finally{await new Promise(r=>s.close(r));await pool.query('DELETE FROM rate_limit_buckets WHERE key=$1',[createHash('sha256').update(`${name}:${prefix}`).digest('hex')]);}
});
test('Phiên đăng nhập: thu hồi một phiên có hiệu lực ngay, logout-all cả access và refresh',async()=>{
 const email=`${prefix}-changed@example.com`;
 const logins=[];for(let i=0;i<2;i++){const login=await request('/api/auth/login','POST',{identifier:email,password,deviceName:`Device ${i}`},null);assert.equal(login.status,200);logins.push(login.body);}
 const a=logins[0],b=logins[1],sessions=(await request('/api/auth/sessions','GET',undefined,a.accessToken)).body.sessions;
 const current=sessions.find(s=>s.current);assert.ok(current);assert.ok(!JSON.stringify(sessions).includes('token_hash'));
 assert.equal((await request(`/api/auth/sessions/${current.id}`,'DELETE',undefined,tokens[1])).status,404);
 assert.equal((await request(`/api/auth/sessions/${current.id}`,'DELETE',undefined,b.accessToken)).status,200);
 assert.equal((await request('/api/auth/me','GET',undefined,a.accessToken)).status,401);
 assert.equal((await request('/api/auth/me','GET',undefined,b.accessToken)).status,200);
 assert.equal((await request('/api/auth/logout-all','POST',{currentPassword:password},b.accessToken)).status,200);
 assert.equal((await request('/api/auth/me','GET',undefined,b.accessToken)).status,401);
 assert.equal((await request('/api/auth/refresh','POST',{refreshToken:b.refreshToken},null)).status,401);
 // Khôi phục JWT fixture bằng version hiện tại cho test tiếp theo.
 const version=(await pool.query('SELECT token_version FROM users WHERE id=$1',[users[0]])).rows[0].token_version;
 tokens[0]=jwt.sign({userId:users[0],ver:version},process.env.JWT_ACCESS_SECRET,{expiresIn:'5m'});
});
test('SMS reset: dùng OTP đúng mục đích, đổi mật khẩu và thu hồi mọi phiên',async()=>{
 const sentBefore=sent.length;assert.equal((await request('/api/auth/forgot-password','POST',{phone},null)).status,200);assert.equal(sent.length,sentBefore+1);
 const message=sent.at(-1);assert.equal(message.channel,'SMS');assert.equal(message.purpose,'RESET');
 assert.equal((await request('/api/auth/verification/confirm','POST',{channel:'SMS',otp:message.otp})).status,400);
 assert.equal((await request('/api/auth/reset-password','POST',{phone,otp:message.otp,newPassword:'New-password-123'},null)).status,200);
 assert.equal((await request('/api/auth/me')).status,401);
 const login=await request('/api/auth/login','POST',{identifier:phone,password:'New-password-123'},null);assert.equal(login.status,200);
 assert.equal((await request('/api/auth/reset-password','POST',{phone,otp:message.otp,newPassword:'Another-password-123'},null)).status,400);
});

test('Email reset gửi đồng thời chỉ một OTP và vô hiệu phiên sau khi đổi mật khẩu',async()=>{
 const email=`${prefix}-changed@example.com`,before=sent.length;
 const responses=await Promise.all([0,1].map(()=>request('/api/auth/forgot-password','POST',{email},null)));
 assert.ok(responses.every(r=>r.status===200));assert.equal(sent.length,before+1);
 const message=sent.at(-1);assert.equal(message.channel,'EMAIL');assert.equal(message.purpose,'RESET');
 assert.equal((await request('/api/auth/reset-password','POST',{email,otp:message.otp,newPassword:'Final-password-123'},null)).status,200);
 const login=await request('/api/auth/login','POST',{identifier:email,password:'Final-password-123'},null);assert.equal(login.status,200);
 assert.equal((await request('/api/auth/reset-password','POST',{email,otp:message.otp,newPassword:'Wrong-repeat-123'},null)).status,400);
});

test('Gửi OTP thất bại rollback; OTP hết hạn hoặc đủ 5 lần sai không được sử dụng',async()=>{
 const service=require('../src/modules/auth/contactService');
 await assert.rejects(service.issue({userId:users[1],purpose:'VERIFY',channel:'EMAIL',sender:async()=>{throw new Error('delivery failed');}}),error=>error.status===503);
 assert.equal((await pool.query('SELECT COUNT(*)::int AS count FROM contact_otps WHERE user_id=$1',[users[1]])).rows[0].count,0);
 let otp;await service.issue({userId:users[1],purpose:'VERIFY',channel:'EMAIL',sender:async m=>{otp=m.otp;}});
 await pool.query("UPDATE contact_otps SET expires_at=NOW()-INTERVAL '1 second' WHERE user_id=$1",[users[1]]);
 await assert.rejects(service.consume({userId:users[1],purpose:'VERIFY',channel:'EMAIL',otp}),error=>error.status===400);
 await pool.query("UPDATE contact_otps SET expires_at=NOW()+INTERVAL '5 minutes',attempts=5 WHERE user_id=$1",[users[1]]);
 await assert.rejects(service.consume({userId:users[1],purpose:'VERIFY',channel:'EMAIL',otp}),error=>error.status===400);
 assert.equal((await pool.query('SELECT email_verified_at FROM users WHERE id=$1',[users[1]])).rows[0].email_verified_at,null);
});
