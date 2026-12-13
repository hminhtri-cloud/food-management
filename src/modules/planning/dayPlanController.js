const {createHash}=require('node:crypto');
const {pool,endpoint,fail,id,text,body,date,servings,transaction,lockUser,recipe}=require('../../shared/domain/foodWorkflow');
const meal=value=>['BREAKFAST','LUNCH','DINNER','SNACK'].includes(value)?value:fail(400,'Bữa ăn không hợp lệ');
const read=async(client,userId,day)=>(await client.query(`SELECT id,recipe_id AS "recipeId",recipe_name AS "recipeName",planned_date::text AS "plannedDate",meal,servings,note,cooking_session_id AS "cookingSessionId",
  COALESCE((SELECT dish_type FROM recipes WHERE id=meal_plans.recipe_id),'OTHER') AS "dishType"
  FROM meal_plans WHERE user_id=$1 AND planned_date=$2 ORDER BY id`,[userId,day])).rows;
const revision=plans=>createHash('sha256').update(JSON.stringify(plans.map(({dishType,...item})=>item))).digest('hex');
const semantic=items=>JSON.stringify(items.map(item=>[item.recipeId,item.meal,item.servings,item.note??null]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
const response=(day,plans)=>({date:day,plans,revision:revision(plans)});
const get=endpoint(async(req,res)=>{const day=date(req.query.date,'date');if(!day)fail(400,'Cần ngày thực đơn');res.json(response(day,await read(pool,req.user.userId,day)));});
const save=endpoint(async(req,res)=>{
  const data=body(req.body),day=date(data.date,'date');if(!day)fail(400,'Cần ngày thực đơn');
  if(typeof data.revision!=='string'||!data.revision.match(/^[a-f0-9]{64}$/))fail(400,'Cần revision của thực đơn đã tải');
  if(!Array.isArray(data.plans)||data.plans.length>100)fail(400,'Tối đa 100 món trong một ngày');
  const seen=new Set();const entries=data.plans.map(value=>{const row=body(value),entry={id:row.id==null?null:id(row.id),recipeId:row.recipeId==null?null:id(row.recipeId),meal:meal(row.meal),servings:servings(row.servings),note:row.note==null?null:text(row.note,'note',1000)};
    const key=`${entry.meal}:${entry.recipeId===null?'deleted:'+entry.id:entry.recipeId}`;if(seen.has(key))fail(400,'Một món chỉ chọn một lần trong cùng bữa; hãy tăng số phần nếu cần');seen.add(key);return entry;});
  const result=await transaction(async client=>{
    await lockUser(client,req.user.userId);const previous=await read(client,req.user.userId,day);
    const requestedIds=new Set();for(const entry of entries)if(entry.id!==null){if(requestedIds.has(entry.id))fail(400,'ID thực đơn bị lặp');requestedIds.add(entry.id);if(!previous.some(item=>item.id===entry.id))fail(404,'Món thực đơn không thuộc ngày hoặc tài khoản này');}
    // A network retry after a successful save is a no-op, including after its revision changed.
    if(semantic(previous)===semantic(entries))return response(day,previous);
    if(revision(previous)!==data.revision)fail(409,'Thực đơn ngày này đã thay đổi trên thiết bị khác. Tải lại trước khi lưu để tránh ghi đè.');
    const ids=new Set(),kept=[];
    for(const entry of entries){
      let existing=entry.id===null?previous.find(item=>item.recipeId===entry.recipeId&&item.meal===entry.meal):previous.find(item=>item.id===entry.id);
      if(entry.id!==null&&!existing)fail(404,'Món thực đơn không thuộc ngày hoặc tài khoản này');
      if(existing&&ids.has(existing.id))fail(400,'ID thực đơn bị lặp');
      let name;if(entry.recipeId===null){if(!existing||existing.recipeId!==null)fail(400,'Chọn công thức còn tồn tại');name=existing.recipeName;}
      else name=(await recipe(client,entry.recipeId)).name;
      if(existing){ids.add(existing.id);kept.push(existing.id);await client.query('UPDATE meal_plans SET cooking_session_id=CASE WHEN recipe_id IS NOT DISTINCT FROM $1 AND servings=$4 THEN cooking_session_id ELSE NULL END,recipe_id=$1,recipe_name=$2,meal=$3,servings=$4,note=$5,updated_at=NOW() WHERE id=$6',[entry.recipeId,name,entry.meal,entry.servings,entry.note,existing.id]);}
      else{const inserted=(await client.query('INSERT INTO meal_plans(user_id,recipe_id,recipe_name,planned_date,meal,servings,note) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id',[req.user.userId,entry.recipeId,name,day,entry.meal,entry.servings,entry.note])).rows[0];kept.push(inserted.id);}
    }
    await client.query('DELETE FROM meal_plans WHERE user_id=$1 AND planned_date=$2 AND NOT(id=ANY($3::int[]))',[req.user.userId,day,kept]);
    return response(day,await read(client,req.user.userId,day));
  });res.json(result);
});
module.exports={get,save,read,revision};
