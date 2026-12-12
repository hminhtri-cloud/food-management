const fs=require('node:fs/promises'),path=require('node:path');
const {canonical,parseMeasure,dishType}=require('./catalog-normalizer.cjs');
const directory=path.resolve(__dirname,'../database/catalog');
async function prepare(){
 const source=JSON.parse(await fs.readFile(path.join(directory,'source-mealdb.json'),'utf8')),editorial=JSON.parse(await fs.readFile(path.join(directory,'editorial.json'),'utf8')),names=JSON.parse(await fs.readFile(path.join(directory,'ingredient-names.json'),'utf8'));const accepted=[],skipped=[],candidates=[];
 for(const meal of source.meals){const ingredients=meal.ingredients.map(item=>({...item,...parseMeasure(item.measure,item.name)}));
  const unknown=ingredients.filter(item=>!item.quantity||!item.unit);if(unknown.length){skipped.push({id:meal.id,name:meal.name,unknown:unknown.map(item=>item.measure)});continue;}
  if(ingredients.length<2||ingredients.length>25)continue;
  if(new Set(ingredients.map(item=>canonical(item.name))).size!==ingredients.length)continue;
  if(!editorial[meal.id]){if(ingredients.every(item=>names[canonical(item.name)]))candidates.push([meal.id,meal.name,dishType(meal)]);continue;}
  const localized=ingredients.map(item=>({...item,sourceName:item.name,name:names[canonical(item.name)]||item.name}));
  if(new Set(localized.map(i=>i.name)).size!==localized.length){skipped.push({id:meal.id,name:meal.name,unknown:['Tên nguyên liệu trùng sau chuẩn hóa, cần biên tập riêng']});continue;}
  accepted.push({...meal,originalName:meal.name,name:editorial[meal.id][0],dishType:editorial[meal.id][1],ingredients:localized});
 }
 await fs.writeFile(path.join(directory,'mealdb-catalog.json'),JSON.stringify({provider:source.provider,fetchedAt:source.fetchedAt,source:source.source,quantityPolicy:'Định lượng tường minh; lb/oz đổi sang g và làm tròn 0.01g; cup là đơn vị riêng, không tự đổi sang ml; không đoán số lượng mơ hồ.',recipes:accepted},null,2)+'\n');
 await fs.writeFile(path.join(directory,'import-report.json'),JSON.stringify({sourceCount:source.meals.length,qualifiedCount:accepted.length,skipped},null,2)+'\n');
 console.log(JSON.stringify({sourceCount:source.meals.length,qualifiedCount:accepted.length,ingredientCount:new Set(accepted.flatMap(m=>m.ingredients.map(i=>i.name))).size,types:accepted.reduce((a,m)=>(a[m.dishType]=(a[m.dishType]||0)+1,a),{}),untranslated:[...new Set(accepted.flatMap(m=>m.ingredients.filter(i=>!names[canonical(i.sourceName)]).map(i=>i.sourceName)))]},null,2));
 if(process.argv.includes('--audit-counts'))console.log(JSON.stringify(accepted.flatMap(meal=>meal.ingredients.filter(item=>item.unit==='cái').map(item=>({recipeId:meal.id,name:item.name,raw:item.measure}))),null,2));
 if(process.argv.includes('--candidates'))console.log(JSON.stringify(candidates,null,2));
 console.log('Excluded editorial entries:',JSON.stringify(Object.entries(editorial).filter(([id])=>!accepted.some(meal=>meal.id===id)).map(([id,item])=>({id,name:item[0]}))));
}
prepare().catch(error=>{console.error(error);process.exitCode=1;});
