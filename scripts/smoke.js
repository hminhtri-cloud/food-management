require('dotenv').config({quiet:true});
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const main=async()=>{
 const user=(process.env.SMOKE_USER_URL||'http://127.0.0.1:3000').replace(/\/$/,''),admin=(process.env.SMOKE_ADMIN_URL||'http://127.0.0.1:3010').replace(/\/$/,'');
 const call=async(base,path,{method='GET',data,token,headers={}}={})=>{const response=await fetch(base+path,{method,headers:{...(token?{Authorization:`Bearer ${token}`} :{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(data!==undefined?{body:JSON.stringify(data)}:{}),signal:AbortSignal.timeout(20000)});
 const value=await response.json();assert.ok(response.ok,`${method} ${path}: HTTP ${response.status} ${value.message||''}`);return value;};
 assert.equal((await call(user,'/api/health')).portal,'user');assert.equal((await call(admin,'/api/health')).portal,'admin');
 console.log('User/Admin health OK');
 if(process.argv.includes('--health-only'))return;
 if(process.env.SMOKE_IDENTIFIER&&process.env.SMOKE_PASSWORD){const session=await call(user,'/api/auth/login',{method:'POST',data:{identifier:process.env.SMOKE_IDENTIFIER,password:process.env.SMOKE_PASSWORD,deviceName:'Deployment smoke'}});const token=session.accessToken;
 try{for(const path of['/api/fridge/summary','/api/units','/api/ingredient-categories','/api/shopping-list','/api/cooking-sessions','/api/meal-plans','/api/statistics/food-waste','/api/settings/notifications','/api/auth/sessions'])await call(user,path,{token});
 if(process.argv.includes('--write')){
  const recipes=process.env.SMOKE_RECIPE_ID?[{id:process.env.SMOKE_RECIPE_ID}]:(await call(user,'/api/recipes?limit=1',{token})).recipes;assert.ok(recipes.length,'Cần ít nhất một công thức');
  const dish=(await call(user,`/api/recipes/${recipes[0].id}`,{token})).recipe;assert.ok(dish.ingredients.length,'Món phải có nguyên liệu');const ingredient=dish.ingredients[0];let shoppingId,batchId;
  try{shoppingId=(await call(user,'/api/shopping-list/items',{method:'POST',token,data:{ingredientId:ingredient.id,quantity:1,unit:ingredient.unit}})).item.id;
   batchId=(await call(user,`/api/shopping-list/items/${shoppingId}/move-to-fridge`,{method:'POST',token,data:{}})).item.fridgeItemId;
   const cooked=await call(user,'/api/cooking-sessions',{method:'POST',token,headers:{'Idempotency-Key':randomUUID()},data:{recipeId:dish.id,note:'Deployment smoke',consumptions:[{fridgeItemId:batchId,quantity:0.01}]}});
   await call(user,`/api/cooking-sessions/${cooked.session.id}`,{token});console.log('Shopping → fridge → cooking → history OK');
  }finally{if(batchId)await call(user,`/api/fridge/${batchId}`,{method:'DELETE',token});if(shoppingId)await call(user,`/api/shopping-list/items/${shoppingId}`,{method:'DELETE',token});}
 }
 console.log('Protected user API OK');}finally{await call(user,'/api/auth/logout',{method:'POST',data:{refreshToken:session.refreshToken}});}}
 if(process.env.SMOKE_ADMIN_IDENTIFIER&&process.env.SMOKE_ADMIN_PASSWORD){const session=await call(admin,'/api/auth/login',{method:'POST',data:{identifier:process.env.SMOKE_ADMIN_IDENTIFIER,password:process.env.SMOKE_ADMIN_PASSWORD,deviceName:'Deployment smoke'}});
 try{for(const path of['/api/admin/recipes','/api/admin/ingredient-categories','/api/admin/users','/api/admin/statistics/overview','/api/admin/reviews'])await call(admin,path,{token:session.accessToken});console.log('Protected admin API OK');}
 finally{await call(admin,'/api/auth/logout',{method:'POST',data:{refreshToken:session.refreshToken}});}}
 if(!process.env.SMOKE_IDENTIFIER)console.log('Chỉ kiểm tra health. Đặt SMOKE_IDENTIFIER/SMOKE_PASSWORD của tài khoản test để kiểm tra nghiệp vụ.');
};
if(require.main===module)main().catch(error=>{console.error(error.message);process.exitCode=1;});
module.exports=main;
