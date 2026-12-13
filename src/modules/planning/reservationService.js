const pool=require('../../config/database');
const {getUnits,planConsumption,cents,unitInfo}=require('../../shared/domain/quantityService');
const order={BREAKFAST:0,LUNCH:1,DINNER:2,SNACK:3};
const planKey=plan=>`${plan.plannedDate}:${plan.meal}:${plan.recipeId}`;
async function allocate(userId,{client=pool,day,draft}={}){
 const reads=[
  ()=>client.query(`SELECT ui.id,ui.ingredient_id AS "ingredientId",i.name,ui.unit,ui.quantity::float8 AS quantity,ui.expires_at::text AS "expiresAt"
    FROM user_ingredients ui JOIN ingredients i ON i.id=ui.ingredient_id WHERE ui.user_id=$1 ORDER BY ui.id`,[userId]),
  ()=>client.query(`SELECT id,recipe_id AS "recipeId",recipe_name AS "recipeName",planned_date::text AS "plannedDate",meal,servings,cooking_session_id AS "cookingSessionId"
    FROM meal_plans WHERE user_id=$1 AND planned_date>=CURRENT_DATE ORDER BY planned_date,id`,[userId]),()=>getUnits(client),()=>client.query('SELECT CURRENT_DATE::text AS today')];
 const values=[];if(client===pool)values.push(...await Promise.all(reads.map(read=>read())));else for(const read of reads)values.push(await read());
  const [batches,stored,units,todayResult]=values;
  const pantry=await require('../catalog/ingredientDefaults').pantryEnabled(client,userId);
 const today=todayResult.rows[0].today;
 const persisted=stored.rows;
 const plans=draft===undefined?persisted:[...persisted.filter(plan=>plan.plannedDate!==day),...draft.map((plan,index)=>{const existing=persisted.find(p=>p.plannedDate===day&&(plan.id?p.id===plan.id:p.recipeId===plan.recipeId&&p.meal===plan.meal));return{...plan,id:existing?.id||0,plannedDate:day,_index:index,cookingSessionId:existing?.recipeId===plan.recipeId&&existing?.servings===plan.servings?existing.cookingSessionId:null};})];
 plans.sort((a,b)=>a.plannedDate.localeCompare(b.plannedDate)||(order[a.meal]-order[b.meal])||(a.id&&b.id?a.id-b.id:a.id?-1:b.id?1:(a._index||0)-(b._index||0)));
 const ids=[...new Set(plans.filter(p=>p.recipeId&&!p.cookingSessionId).map(p=>p.recipeId))];
  const ingredients=ids.length?(await client.query(`SELECT ri.recipe_id AS "recipeId",ri.ingredient_id AS "ingredientId",i.name,i.is_pantry_staple AS "isPantryStaple",ri.quantity::float8 AS quantity,ri.unit,ri.measure_text AS "measureText",r.quantity_notes AS "quantityNotes"
   FROM recipe_ingredients ri JOIN ingredients i ON i.id=ri.ingredient_id JOIN recipes r ON r.id=ri.recipe_id WHERE ri.recipe_id=ANY($1::int[]) ORDER BY ri.ingredient_id`,[ids])).rows:[];
 const stock=batches.rows.map(batch=>({...batch,originalQuantity:batch.quantity,reservedQuantity:0,usable:batch.expiresAt===null||batch.expiresAt>=today}));
 const allocations=[],needs=[];
 for(const plan of plans){if(plan.cookingSessionId||plan.plannedDate<today||!plan.recipeId)continue;
   const required=ingredients.filter(item=>item.recipeId===plan.recipeId&&!(pantry&&item.isPantryStaple));
  const available=stock.filter(batch=>batch.usable&&(!batch.expiresAt||batch.expiresAt>=plan.plannedDate));
   const result=planConsumption(required,available,units,plan.servings);
   if(!required.length&&ingredients.some(i=>i.recipeId===plan.recipeId&&pantry&&i.isPantryStaple))result.canCook=true;
  if(required[0]?.quantityNotes)result.canCook=false;
  const used=result.consumed.map(item=>({fridgeItemId:item.id,ingredientId:item.ingredientId,quantity:item.used,unit:item.unit}));
  for(const item of used){const batch=stock.find(value=>value.id===item.fridgeItemId);batch.quantity=(cents(batch.quantity)-cents(item.quantity))/100;batch.reservedQuantity=(cents(batch.reservedQuantity)+cents(item.quantity))/100;}
  allocations.push({key:planKey(plan),planId:plan.id,recipeId:plan.recipeId,meal:plan.meal,plannedDate:plan.plannedDate,used,canCook:result.canCook});
  if(plan.plannedDate===day)for(const item of required){if(item.quantity==null){needs.push({recipeId:plan.recipeId,recipeName:plan.recipeName||'',meal:plan.meal,ingredientId:item.ingredientId,name:item.name,unit:item.unit,requiredQuantity:null,reservedQuantity:0,missingQuantity:null,expiredQuantity:0,status:'UNSPECIFIED',measureText:item.measureText||'Nguồn chưa ghi lượng'});continue;}const info=unitInfo(item.unit,units),held=used.filter(u=>u.ingredientId===item.ingredientId).reduce((total,u)=>total+cents(u.quantity)*unitInfo(u.unit,units).factor/info.factor,0)/100;
   const expired=stock.filter(b=>b.ingredientId===item.ingredientId&&b.expiresAt&&b.expiresAt<plan.plannedDate&&unitInfo(b.unit,units).group===info.group).reduce((total,b)=>total+b.originalQuantity*unitInfo(b.unit,units).factor/info.factor,0);
   const requiredQuantity=Number((item.quantity*plan.servings).toFixed(2)),missingQuantity=Number(Math.max(0,requiredQuantity-held).toFixed(2));
   needs.push({recipeId:plan.recipeId,recipeName:plan.recipeName||'',meal:plan.meal,ingredientId:item.ingredientId,name:item.name,unit:item.unit,requiredQuantity,reservedQuantity:held,missingQuantity,expiredQuantity:expired,status:missingQuantity>0?(expired>0&&held===0?'EXPIRED':'MISSING'):'RESERVED'});
  }
  if(plan.plannedDate===day&&required[0]?.quantityNotes)needs.push({recipeId:plan.recipeId,recipeName:plan.recipeName||'',meal:plan.meal,ingredientId:0,name:'Ghi chú nguồn',unit:'',requiredQuantity:null,reservedQuantity:0,missingQuantity:null,expiredQuantity:0,status:'UNSPECIFIED',measureText:required[0].quantityNotes});
 }
 return {stock,allocations,needs,units,today};
}
function forCandidate(allocation,recipeId,day,meal){
 const own=allocation.allocations.filter(item=>item.recipeId===recipeId&&item.plannedDate===day&&item.meal===meal).flatMap(item=>item.used);
 return allocation.stock.map(batch=>({...batch,ingredient_id:batch.ingredientId,quantity:batch.quantity+own.filter(item=>item.fridgeItemId===batch.id).reduce((total,item)=>total+item.quantity,0),usable:batch.usable&&(!batch.expiresAt||batch.expiresAt>=day)})).filter(item=>item.usable&&item.quantity>0);
}
module.exports={allocate,forCandidate,planKey};
