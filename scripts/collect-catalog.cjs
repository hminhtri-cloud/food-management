// Reproducible source snapshot. Run explicitly; deployment seeds do not need network.
const fs=require('node:fs/promises'),path=require('node:path');
const directory=path.resolve(__dirname,'../database/catalog');
async function collect(){
 await fs.mkdir(directory,{recursive:true});const found=new Map();
 for(const letter of 'abcdefghijklmnopqrstuvwxyz'){
  let response;for(let attempt=0;attempt<3;attempt++){try{const r=await fetch(`https://www.themealdb.com/api/json/v1/1/search.php?f=${letter}`,{signal:AbortSignal.timeout(30000)});if(!r.ok)throw new Error(`HTTP ${r.status}`);response=await r.json();break;}catch(error){if(attempt===2)throw error;await new Promise(resolve=>setTimeout(resolve,1000));}}
  for(const meal of response.meals||[])found.set(meal.idMeal,meal);console.log(letter,(response.meals||[]).length);
 }
 const meals=[...found.values()].sort((a,b)=>Number(a.idMeal)-Number(b.idMeal));
 // Only attribution, ingredient facts, quantities and source URLs; no copied method text.
 const snapshot={provider:'TheMealDB',fetchedAt:new Date().toISOString(),source:'https://www.themealdb.com/api.php',meals:meals.map(m=>({id:m.idMeal,name:m.strMeal,category:m.strCategory,area:m.strArea,image:m.strMealThumb,source:m.strSource,ingredients:Array.from({length:20},(_,i)=>({name:m['strIngredient'+(i+1)]?.trim(),measure:m['strMeasure'+(i+1)]?.trim()||''})).filter(i=>i.name)}))};
 await fs.writeFile(path.join(directory,'source-mealdb.json'),JSON.stringify(snapshot,null,2)+'\n');console.log('Collected',meals.length,'source recipes');
}
collect().catch(error=>{console.error(error.message);process.exitCode=1;});
