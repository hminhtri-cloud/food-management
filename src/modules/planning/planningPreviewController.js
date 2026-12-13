const {endpoint,body,id,date,servings,fail}=require('../../shared/domain/foodWorkflow');
const {loadRecipes,parseFilters,paginate,getContext,matchRecipe}=require('../recipes/recipeService');
const {allocate,forCandidate}=require('./reservationService');
const preview=endpoint(async(req,res)=>{
 const data=body(req.body),day=date(data.date,'date');if(!day)fail(400,'Cần ngày thực đơn');
 if(!Array.isArray(data.plans)||data.plans.length>100)fail(400,'Tối đa 100 món');
 const meal=data.meal||'LUNCH';if(!['BREAKFAST','LUNCH','DINNER','SNACK'].includes(meal))fail(400,'Bữa ăn không hợp lệ');
 const seen=new Set();const draft=data.plans.map(value=>{const row=body(value);if(!['BREAKFAST','LUNCH','DINNER','SNACK'].includes(row.meal))fail(400,'Bữa ăn không hợp lệ');const recipeId=row.recipeId==null?null:id(row.recipeId);const key=`${row.meal}:${recipeId===null?'deleted:'+row.id:recipeId}`;if(seen.has(key))fail(400,'Món bị lặp trong bữa');seen.add(key);return {id:row.id==null?0:id(row.id),recipeId,meal:row.meal,servings:servings(row.servings)};});
 const filters=parseFilters({page:String(data.page||1),limit:String(data.limit||30),...(data.search===undefined?{}:{search:data.search}),...(data.dishType==null?{}:{dishType:data.dishType}),...(data.cuisine==null?{}:{cuisine:data.cuisine}),...(data.sort==null?{}:{sort:data.sort}),regionIds:'all'});
 const [allocation,context,catalog]=await Promise.all([allocate(req.user.userId,{day,draft}),getContext(req.user.userId),loadRecipes(req.user.userId,{search:filters.search,dishType:filters.dishType,cuisine:filters.cuisine})]);
 const recipes=catalog.map(recipe=>{const selected=draft.find(plan=>plan.recipeId===recipe.id&&plan.meal===meal);const stock=forCandidate(allocation,recipe.id,day,meal);
  const result=matchRecipe(recipe,recipe.ingredients,stock,context.preferences,context.units,selected?.servings||1);
   result.quantityMatchPercentage=result.ingredients.length?Math.round(100*result.ingredients.reduce((total,i)=>total+(i.assumedPantry?1:i.quantity==null?0:Math.min(1,i.availableQuantity/(i.quantity*result.servings))),0)/result.ingredients.length):0;
  result.selected=!!selected;result.reservedIngredientCount=result.ingredients.filter(i=>allocation.stock.some(batch=>batch.ingredientId===i.id&&batch.reservedQuantity>0)).length;
  return result;
 }).sort((a,b)=>(filters.sort==='frequent'?b.cookedCount-a.cookedCount:0)||b.matchPercentage-a.matchPercentage||b.quantityMatchPercentage-a.quantityMatchPercentage||Number(b.canCook)-Number(a.canCook)||a.name.localeCompare(b.name,'vi')||a.id-b.id);
 const names=new Map(catalog.map(recipe=>[recipe.id,recipe.name]));
 // Filter does not limit reservation accounting; selected dish names are resolved separately.
 const missingIds=[...new Set(allocation.needs.filter(n=>!names.has(n.recipeId)).map(n=>n.recipeId))];
 if(missingIds.length){const rows=(await require('../../config/database').query('SELECT id,name FROM recipes WHERE id=ANY($1::int[])',[missingIds])).rows;for(const row of rows)names.set(row.id,row.name);}
 res.json({...paginate(recipes,filters),reservationNeeds:allocation.needs.map(need=>({...need,recipeName:names.get(need.recipeId)||need.recipeName})),reservationBasis:'UPCOMING_UNCOOKED_PLANS_AND_CURRENT_DRAFT',date:day});
});
module.exports={preview};
