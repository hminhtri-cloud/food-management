const { pool,endpoint,fail,id,text,body,quantity,date,servings,transaction,lockUser,recipe,getUnits,unitInfo,cents,paging,pagination } = require("../../shared/domain/foodWorkflow");

const range = require('../../shared/domain/dateRange');
const planColumns='id,recipe_id AS "recipeId",recipe_name AS "recipeName",planned_date::text AS "plannedDate",meal,servings,note,cooking_session_id AS "cookingSessionId",created_at AS "createdAt",updated_at AS "updatedAt",COALESCE((SELECT dish_type FROM recipes WHERE id=meal_plans.recipe_id),\'OTHER\') AS "dishType"';
const getPlan=async(client,userId,planId)=>{const item=(await client.query(`SELECT ${planColumns} FROM meal_plans WHERE id=$1 AND user_id=$2`,[planId,userId])).rows[0];if(!item)fail(404,"Không tìm thấy thực đơn của bạn");return item;};
const meal = value=>["BREAKFAST","LUNCH","DINNER","SNACK"].includes(value)?value:fail(400,"meal không hợp lệ");
const listPlans=endpoint(async(req,res)=>{const period=range(req.query),p=paging(req.query),params=[req.user.userId,period.from,period.to];
 const where="WHERE user_id=$1 AND planned_date BETWEEN $2::date AND $3::date";
 const total=(await pool.query(`SELECT COUNT(*)::int AS total FROM meal_plans ${where}`,params)).rows[0].total;
 res.json({plans:(await pool.query(`SELECT ${planColumns} FROM meal_plans ${where} ORDER BY planned_date,meal,id LIMIT $4 OFFSET $5`,[...params,p.limit,p.offset])).rows,period,pagination:pagination(total,p)});
});
const savePlan=update=>endpoint(async(req,res)=>{const data=body(req.body),planId=update?id(req.params.id):null;
 if(update&&!['recipeId','plannedDate','meal','servings','note'].some(k=>Object.hasOwn(data,k)))fail(400,"Không có trường cập nhật");
 const item=await transaction(async client=>{await lockUser(client,req.user.userId);const previous=update?await getPlan(client,req.user.userId,planId):{};
 const value={...previous,...Object.fromEntries(['recipeId','plannedDate','meal','servings','note'].filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]))};
 const dish=await recipe(client,id(value.recipeId,"recipeId")),plannedDate=date(value.plannedDate,"plannedDate");if(!plannedDate)fail(400,"Cần plannedDate");
 const values=[dish.id,dish.name,plannedDate,meal(value.meal),servings(value.servings),value.note==null?null:text(value.note,"note",1000),req.user.userId];
 let result;if(update)result=await client.query(`UPDATE meal_plans SET cooking_session_id=CASE WHEN recipe_id=$1 AND servings=$5 THEN cooking_session_id ELSE NULL END,recipe_id=$1,recipe_name=$2,planned_date=$3,meal=$4,servings=$5,note=$6,updated_at=NOW() WHERE user_id=$7 AND id=$8 RETURNING id`,[...values,planId]);
 else result=await client.query(`INSERT INTO meal_plans(recipe_id,recipe_name,planned_date,meal,servings,note,user_id) VALUES($1,$2,$3,$4,$5,$6,$7) RETURNING id`,values);
 return getPlan(client,req.user.userId,result.rows[0].id);});res.status(update?200:201).json({plan:item});
});
const deletePlan=endpoint(async(req,res)=>{await transaction(async client=>{await lockUser(client,req.user.userId);const result=await client.query("DELETE FROM meal_plans WHERE id=$1 AND user_id=$2 RETURNING id",[id(req.params.id),req.user.userId]);if(!result.rows.length)fail(404,"Không tìm thấy thực đơn");});res.json({message:"Đã xóa thực đơn"});});
const buildShopping=async(client,userId,period)=>{
 const warnings=[];
 const pantry=await require('../catalog/ingredientDefaults').pantryEnabled(client,userId);
 const plans=(await client.query("SELECT * FROM meal_plans WHERE user_id=$1 AND cooking_session_id IS NULL AND planned_date BETWEEN $2 AND $3 ORDER BY planned_date,id",[userId,period.from,period.to])).rows;
 if(plans.some(p=>!p.recipe_id))fail(409,"Có món trong thực đơn đã bị xóa");
 const units=await getUnits(client),pools=(await client.query(`SELECT ingredient_id,quantity::float8 AS quantity,unit,expires_at::text AS expiry FROM user_ingredients
 WHERE user_id=$1 AND quantity>0 AND(expires_at IS NULL OR expires_at>=CURRENT_DATE)
 UNION ALL SELECT ingredient_id,quantity::float8,unit,NULL::text FROM shopping_items WHERE user_id=$1 AND moved_at IS NULL`,[userId])).rows
 .map(row=>({...row,info:unitInfo(row.unit,units),remaining:cents(row.quantity)*unitInfo(row.unit,units).factor})).sort((a,b)=>(a.expiry||'9999-12-31').localeCompare(b.expiry||'9999-12-31'));
 const needs=new Map();
 for(const plan of plans){const dish=await recipe(client,plan.recipe_id),plannedDate=typeof plan.planned_date==='string'?plan.planned_date:(await client.query("SELECT planned_date::text AS date FROM meal_plans WHERE id=$1",[plan.id])).rows[0].date;
 if(dish.quantityNotes)warnings.push({recipeId:dish.id,message:dish.quantityNotes});
  for(const ingredient of dish.ingredients){if(pantry&&ingredient.isPantryStaple)continue;if(ingredient.quantity==null){warnings.push({recipeId:dish.id,ingredientId:ingredient.ingredientId,message:ingredient.measureText||'Chưa có định lượng'});continue;}const info=unitInfo(ingredient.unit,units);let missing=cents(ingredient.quantity)*plan.servings*info.factor;
 for(const available of pools.filter(p=>p.ingredient_id===ingredient.ingredientId&&p.info.group===info.group&&(!p.expiry||p.expiry>=plannedDate))){const used=Math.min(missing,available.remaining);missing-=used;available.remaining-=used;}
 if(missing){const k=JSON.stringify([ingredient.ingredientId,info.group]);const entry=needs.get(k)||{ingredientId:ingredient.ingredientId,unit:info.group==='mass'?'g':info.group==='volume'?'ml':info.code,base:0};entry.base+=missing;needs.set(k,entry);}
 }}
 const added=[];for(const need of needs.values()){const amount=quantity(Math.ceil(need.base)/100);const inserted=(await client.query(`INSERT INTO shopping_items(user_id,ingredient_id,quantity,unit) VALUES($1,$2,$3,$4) RETURNING id,ingredient_id AS "ingredientId",quantity::float8 AS quantity,unit`,[userId,need.ingredientId,amount,need.unit])).rows[0];added.push(inserted);}
 return{items:added,period,warnings};
};
const planShopping=endpoint(async(req,res)=>{
 const data=body(req.body);if(data.from===undefined||data.to===undefined)fail(400,"Cần from và to");const period=range(data,31);
 const result=await transaction(async client=>{await lockUser(client,req.user.userId);return buildShopping(client,req.user.userId,period);});
 res.status(result.items.length?201:200).json(result);
});
module.exports={listPlans,createPlan:savePlan(false),updatePlan:savePlan(true),deletePlan,planShopping,range,buildShopping};
