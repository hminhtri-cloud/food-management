const {randomInt,createHash}=require('node:crypto');
const {pool,endpoint,fail,body,date,id,servings,transaction,lockUser}=require('../../shared/domain/foodWorkflow');
const {loadRecipes,getContext,matchRecipe}=require('../recipes/recipeService');
const {planConsumption,cents}=require('../../shared/domain/quantityService');
const {read,revision}=require('./dayPlanController');
const {allocate}=require('./reservationService');
const {buildShopping}=require('./planningController');
const meals=['BREAKFAST','LUNCH','DINNER','SNACK'];
const courseTypes=['SAVORY','SOUP','VEGETABLE','SALAD','STAPLE','SNACK','DESSERT','DRINK','OTHER'];
const addDays=(day,offset)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+offset);return d.toISOString().slice(0,10);};
function settings(value){
 const data=body(value),start=date(data.startDate,'startDate'),days=data.days;
 if(!start||!Number.isInteger(days)||days<1||days>14)fail(400,'Chọn từ 1 đến 14 ngày');
 if(!Array.isArray(data.meals)||!data.meals.length||data.meals.length>4||data.meals.some(m=>!meals.includes(m))||new Set(data.meals).size!==data.meals.length)fail(400,'Chọn các bữa sáng, trưa, tối hoặc bữa phụ');
 if(!['FRIDGE','ANY'].includes(data.mode))fail(400,'Chọn dựa vào tủ lạnh hoặc chọn tự do');
 if(data.includeDessert!==undefined&&typeof data.includeDessert!=='boolean')fail(400,'includeDessert phải là boolean');
  const cuisine=data.cuisine??'ALL',source=data.source??'ALL';
  if(!['ALL','VIETNAMESE','INTERNATIONAL'].includes(cuisine)||!['ALL','FAVORITES','COOKED'].includes(source))fail(400,'Bộ lọc món không hợp lệ');
  const regionIds=data.regionIds??[],excludeRecipeIds=data.excludeRecipeIds??[];
  if(!Array.isArray(regionIds)||regionIds.length>30||!Array.isArray(excludeRecipeIds)||excludeRecipeIds.length>168)fail(400,'Danh sách bộ lọc không hợp lệ');
  regionIds.forEach(v=>id(v,'regionId'));excludeRecipeIds.forEach(v=>id(v,'recipeId'));
  let mealCourses=null;
  if(data.mealCourses!==undefined){
    mealCourses=body(data.mealCourses);let total=0;
    if(Object.keys(mealCourses).some(m=>!data.meals.includes(m)))fail(400,'Chỉ đặt số món cho bữa đã chọn');
    for(const meal of data.meals){
      const counts=body(mealCourses[meal]);let n=0;
      for(const [type,count] of Object.entries(counts)){if(!courseTypes.includes(type)||!Number.isInteger(count)||count<0||count>4)fail(400,'Số món mỗi loại từ 0 đến 4');n+=count;}
      if(!n)fail(400,'Mỗi bữa đã chọn cần ít nhất một món');total+=n;
    }
    if(total>12)fail(400,'Chọn tối đa 12 món mỗi ngày');
  }
  const reservations=data.previewReservations??[];
  if(!Array.isArray(reservations)||reservations.length>168)fail(400,'Danh sách giữ chỗ xem trước không hợp lệ');
  const previewReservations=reservations.map(value=>{const p=body(value),day=date(p.date,'date');if(!day||day>=start&&day<addDays(start,days))fail(400,'Không giữ chỗ trùng ngày đang xếp');return{date:day,recipeId:id(p.recipeId,'recipeId'),servings:servings(p.servings)};});
  return{start,days,meals:meals.filter(m=>data.meals.includes(m)),mode:data.mode,servings:servings(data.servings),includeDessert:data.includeDessert!==false,cuisine,source,regionIds,excludeRecipeIds,mealCourses,previewReservations};
}
function coursesFor(config,meal){
  if(config.mealCourses)return Object.entries(config.mealCourses[meal]).flatMap(([type,count])=>Array.from({length:count},()=>[type]));
  const types=meal==='BREAKFAST'?['STAPLE','SNACK']:meal==='SNACK'?['DESSERT','SNACK']:['SAVORY','STAPLE','VEGETABLE'];
  return [types,...(['LUNCH','DINNER'].includes(meal)?[['SOUP']]:[]),...(config.includeDessert&&['LUNCH','DINNER'].includes(meal)?[['DESSERT']]:[])];
}
function consume(dish,stock,context,day,multiplier){
 const available=stock.filter(s=>!s.expiresAt||s.expiresAt>=day);
 const required=dish.ingredients.filter(i=>!(i.isPantryStaple&&context.preferences.pantry_enabled!==false));
 const result=planConsumption(required,available,context.units,multiplier);
 if(!required.length&&dish.ingredients.length)result.canCook=true;
 if(result.canCook)for(const used of result.consumed){const batch=stock.find(s=>s.id===used.id);batch.quantity=(cents(batch.quantity)-cents(used.used))/100;}
 return result.canCook;
}
function choose(catalog,stock,context,settings,day,types,used){
 const available=stock.filter(s=>!s.expiresAt||s.expiresAt>=day);
 let options=catalog.filter(r=>types.includes(r.dishType)&&r.matchesPreferences&&r.ingredients.length&&
  r.ingredients.every(i=>i.quantity!=null||i.isPantryStaple&&context.preferences.pantry_enabled!==false)&&
  (settings.mode==='ANY'||matchRecipe(r,r.ingredients,available,context.preferences,context.units,settings.servings).canCook));
 if(!options.length)return null;
  const familiar=options.filter(r=>r.cuisine==='VIETNAMESE');if(settings.cuisine==='ALL'&&familiar.length)options=familiar;
 const fresh=options.filter(r=>!used.has(r.id));if(fresh.length)options=fresh;
 // Prefer stock match, but randomize within the best candidates; never treat this as a saved write.
 if(settings.mode==='FRIDGE'){
  options=options.map(r=>matchRecipe(r,r.ingredients,available,context.preferences,context.units,settings.servings)).sort((a,b)=>Number(b.shouldCookSoon)-Number(a.shouldCookSoon)||b.matchPercentage-a.matchPercentage);
  options=options.slice(0,Math.min(options.length,12));
 }
 const picked=options[randomInt(options.length)];
 if(settings.mode==='FRIDGE'&&!consume(picked,stock,context,day,settings.servings))return null;
 used.add(picked.id);return picked;
}
const generate=endpoint(async(req,res)=>{
 const config=settings(req.body),today=(await pool.query('SELECT CURRENT_DATE::text AS day')).rows[0].day;
 if(config.start<today||config.start>addDays(today,365))fail(400,'Chọn ngày bắt đầu từ hôm nay, trong vòng một năm');
 const [allRecipes,context,allocation]=await Promise.all([loadRecipes(req.user.userId),getContext(req.user.userId),allocate(req.user.userId)]);
 const catalog=allRecipes.filter(r=>(config.cuisine==='ALL'||r.cuisine===config.cuisine)&&(!config.regionIds.length||config.regionIds.includes(r.regionId))&&(config.source==='ALL'||config.source==='FAVORITES'&&r.isFavorite||config.source==='COOKED'&&r.cookedCount>0)&&!config.excludeRecipeIds.includes(r.id));
 const stock=allocation.stock.map(s=>({...s,ingredient_id:s.ingredientId})),used=new Set(),days=[],warnings=[];
 for(const reservation of config.previewReservations){
  const dish=allRecipes.find(r=>r.id===reservation.recipeId);
  if(!dish)fail(404,'Món trong bản xem trước đã bị xóa');
  used.add(dish.id);
  if(config.mode==='FRIDGE'){
   // Persisted days are already included in allocate(); preview reservations
   // must only describe unsaved days to avoid double-reserving.
   if((await read(pool,req.user.userId,reservation.date)).length)fail(409,'Một ngày xem trước đã được lưu trên thiết bị khác. Tải lại lịch.');
   if(!consume(dish,stock,context,reservation.date,reservation.servings))fail(422,'Kho đã thay đổi, chưa đủ giữ các ngày còn lại. Đóng và xếp lại hoặc chọn tự do.');
  }
 }
 for(let index=0;index<config.days;index++){
  const day=addDays(config.start,index),existing=await read(pool,req.user.userId,day);
  if(existing.length){existing.forEach(p=>used.add(p.recipeId));days.push({date:day,revision:revision(existing),retained:true,plans:existing});continue;}
  const plans=[];
  for(const meal of config.meals){
   const courses=coursesFor(config,meal);
   const inMeal=new Set();
   for(const course of courses){
    const dish=choose(catalog.filter(r=>!inMeal.has(r.id)),stock,context,config,day,course,used);
    if(!dish){warnings.push({date:day,meal,message:config.mode==='FRIDGE'?'Tủ chưa đủ nguyên liệu cho một món trong bữa.':'Chưa có món phù hợp với khẩu vị cho một phần bữa.'});continue;}
    inMeal.add(dish.id);plans.push({recipeId:dish.id,recipeName:dish.name,dishType:dish.dishType,meal,servings:config.servings});
   }
  }
  days.push({date:day,revision:revision([]),retained:false,plans});
 }
 if(!days.some(d=>!d.retained&&d.plans.length))fail(422,config.mode==='FRIDGE'?'Tủ chưa đủ để xếp thêm bữa. Thử chọn tự do hoặc thêm nguyên liệu.':'Các ngày này đã có thực đơn, hoặc chưa có món phù hợp. Chọn ngày khác.');
 res.json({days,mode:config.mode,warnings,requiresConfirmation:true,message:'Xem lại rồi xác nhận. Các ngày đã có thực đơn được giữ nguyên.'});
});
const confirm=endpoint(async(req,res)=>{
 const input=body(req.body),key=req.get('Idempotency-Key');
 if(typeof key!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(key))fail(400,'Cần Idempotency-Key dạng UUID');
 if(!Array.isArray(input.days)||!input.days.length||input.days.length>14||!['FRIDGE','ANY'].includes(input.mode))fail(400,'Thực đơn xem trước không hợp lệ');
 const days=input.days.map(day=>{
  body(day);const dayDate=date(day.date,'date');
  if(!dayDate||typeof day.revision!=='string'||!/^[a-f0-9]{64}$/.test(day.revision)||typeof day.retained!=='boolean'||!Array.isArray(day.plans)||day.plans.length>12)fail(400,'Ngày thực đơn không hợp lệ');
  const seen=new Set();
  const plans=day.plans.map(plan=>{
   body(plan);if(!meals.includes(plan.meal))fail(400,'Bữa ăn không hợp lệ');
   const p={recipeId:id(plan.recipeId,'recipeId'),meal:plan.meal,servings:servings(plan.servings)};
   const unique=p.meal+':'+p.recipeId;if(seen.has(unique))fail(400,'Món bị lặp trong bữa');seen.add(unique);return p;
  });return{date:dayDate,revision:day.revision,retained:day.retained,plans};
 }).sort((a,b)=>a.date.localeCompare(b.date));
 if(new Set(days.map(d=>d.date)).size!==days.length||days.some((d,i)=>d.date!==addDays(days[0].date,i)))fail(400,'Chọn các ngày liên tiếp, không trùng');
 const fingerprint=createHash('sha256').update(JSON.stringify({days,mode:input.mode})).digest('hex');
 const result=await transaction(async client=>{
  await lockUser(client,req.user.userId);
  const previous=(await client.query("SELECT fingerprint,result FROM workflow_requests WHERE user_id=$1 AND request_key=$2 AND operation='RANDOM_PLAN'",[req.user.userId,key])).rows[0];
  if(previous){if(previous.fingerprint!==fingerprint)fail(409,'Mã xác nhận đã dùng cho thực đơn khác');return{...previous.result,replayed:true};}
  const today=(await client.query('SELECT CURRENT_DATE::text AS day')).rows[0].day;
  if(days[0].date<today||days.at(-1).date>addDays(today,378))fail(400,'Không tự xếp lại ngày đã qua');
  const [catalog,context]=await Promise.all([loadRecipes(req.user.userId),getContext(req.user.userId)]);
  const allocation=await allocate(req.user.userId,{client}),stock=allocation.stock.map(s=>({...s,ingredient_id:s.ingredientId}));
  let count=0;
  for(const day of days){
   const existing=await read(client,req.user.userId,day.date);
   if(revision(existing)!==day.revision)fail(409,'Thực đơn đã thay đổi. Xếp lại để không ghi đè.');
   if(day.retained){
    const signature=plans=>JSON.stringify(plans.map(p=>[p.recipeId,p.meal,p.servings]).sort());
    if(signature(existing)!==signature(day.plans))fail(409,'Không thay đổi món của ngày đã có thực đơn bằng thao tác ngẫu nhiên');
    continue;
   }
   if(existing.length)fail(409,'Ngày này đã có thực đơn; không tự ghi đè.');
   for(const plan of day.plans){
    const dish=catalog.find(r=>r.id===plan.recipeId);
    if(!dish)fail(404,'Một món đã bị xóa. Xếp lại thực đơn.');
    if(!dish.matchesPreferences)fail(409,'Món không còn phù hợp với kiêng ăn/dị ứng của anh. Xếp lại thực đơn.');
    if(input.mode==='FRIDGE'&&!consume(dish,stock,context,day.date,plan.servings))fail(409,'Tủ lạnh đã thay đổi, không đủ lượng cho thực đơn này. Xếp lại hoặc chọn tự do.');
    await client.query('INSERT INTO meal_plans(user_id,recipe_id,recipe_name,planned_date,meal,servings) VALUES($1,$2,$3,$4,$5,$6)',[req.user.userId,dish.id,dish.name,day.date,plan.meal,plan.servings]);count++;
   }
  }
  if(!count)fail(400,'Chưa có món mới để lưu');
  const shopping=await buildShopping(client,req.user.userId,{from:days[0].date,to:days.at(-1).date});
  const result={message:'Đã xếp thực đơn và tạo danh sách cần mua',createdPlans:count,days,shopping};
  await client.query("INSERT INTO workflow_requests(user_id,request_key,operation,fingerprint,result) VALUES($1,$2,'RANDOM_PLAN',$3,$4)",[req.user.userId,key,fingerprint,JSON.stringify(result)]);
  return result;
 });
 res.status(result.replayed?200:201).json(result);
});
module.exports={generate,confirm,settings,addDays,coursesFor};
