const fs=require('node:fs/promises'),path=require('node:path');
const selections={
 'canh-chua-ca-loc':['Canh chua cá lóc','SOUP'], 'thit-kho-tieu':['Thịt kho tiêu','SAVORY'],
 'thit-kho-tau':['Thịt kho tàu','SAVORY'],'thit-rang-chay-canh':['Thịt rang cháy cạnh','SAVORY'],
 'suon-xao-chua-ngot':['Sườn xào chua ngọt','SAVORY'],'ca-kho-to':['Cá kho tộ','SAVORY'],
 'ca-kho-rieng':['Cá kho riềng','SAVORY'],'ga-kho-gung':['Gà kho gừng','SAVORY'],
 'ga-rang-gung':['Gà rang gừng','SAVORY'],'ga-rang-muoi':['Gà rang muối','SAVORY'],
 'ga-chien-nuoc-mam':['Gà chiên nước mắm','SAVORY'],'canh-ga-chien-nuoc-mam':['Cánh gà chiên nước mắm','SAVORY'],
 'tom-rang-thit':['Tôm rang thịt','SAVORY'],'tom-rim':['Tôm rim','SAVORY'],
 'tom-rim-nuoc-dua':['Tôm rim nước dừa','SAVORY'],'tom-rang-muoi':['Tôm rang muối','SAVORY'],
 'dau-phu-sot-ca-chua':['Đậu phụ sốt cà chua','SAVORY'],'dau-phu-nhoi-thit':['Đậu phụ nhồi thịt','SAVORY'],
 'thit-bo-xao-hanh-tay':['Thịt bò xào hành tây','SAVORY'],'bo-luc-lac':['Bò lúc lắc','SAVORY'],
 'thit-bo-xao-can-toi':['Thịt bò xào cần tỏi','SAVORY'],'bo-xao-la-lot':['Bò xào lá lốt','SAVORY'],
 'cha-la-lot':['Chả lá lốt','SAVORY'],'cha-trung':['Chả trứng','SAVORY'],
 'trung-chien-thit-bam':['Trứng chiên thịt băm','SAVORY'],'trung-duc-thit':['Trứng đúc thịt','SAVORY'],
 'canh-rau-ngot-thit-bam':['Canh rau ngót thịt băm','SOUP'],'canh-rau-ngot':['Canh rau ngót','SOUP'],
 'canh-mong-toi':['Canh mồng tơi','SOUP'],'canh-cua':['Canh cua','SOUP'],
 'canh-cua-mong-toi':['Canh cua mồng tơi','SOUP'],'canh-bi-do':['Canh bí đỏ','SOUP'],
 'canh-bi-do-thit-bam':['Canh bí đỏ thịt băm','SOUP'],'canh-bi-xanh-nau-tom':['Canh bí xanh nấu tôm','SOUP'],
 'canh-bi-dao':['Canh bí đao','SOUP'],'canh-kho-qua-nhoi-thit':['Canh khổ qua nhồi thịt','SOUP'],
 'canh-muop':['Canh mướp','SOUP'],'canh-suon':['Canh sườn','SOUP'],
 'canh-suon-khoai-tay':['Canh sườn khoai tây','SOUP'],'canh-chua-ca':['Canh chua cá','SOUP'],
 'canh-ca-nau-dua':['Canh cá nấu dưa','SOUP'],'canh-ngao-chua':['Canh ngao chua','SOUP'],
 'canh-chua-thit-bam':['Canh chua thịt băm','SOUP'],'canh-trung-ca-chua':['Canh trứng cà chua','SOUP'],
 'rau-muong-xao-toi':['Rau muống xào tỏi','VEGETABLE'],'rau-muong-luoc':['Rau muống luộc','VEGETABLE'],
 'rau-lang-xao-toi':['Rau lang xào tỏi','VEGETABLE'],'rau-bi-xao-toi':['Rau bí xào tỏi','VEGETABLE'],
 'su-su-xao-trung':['Su su xào trứng','VEGETABLE'],'bap-cai-xao':['Bắp cải xào','VEGETABLE'],
 'su-hao-xao':['Su hào xào','VEGETABLE'],'dua-xao-long':['Dưa xào lòng','SAVORY'],
 'dau-dua-xao':['Đậu đũa xào','VEGETABLE'],'gia-do-xao':['Giá đỗ xào','VEGETABLE'],
 'nom-du-du':['Nộm đu đủ','SALAD'],'nom-hoa-chuoi':['Nộm hoa chuối','SALAD'],
 'goi-ga-bap-cai':['Gỏi gà bắp cải','SALAD'],'nom-dua-chuot':['Nộm dưa chuột','SALAD'],
 'nem-ran':['Nem rán','SNACK'],'goi-cuon':['Gỏi cuốn','SNACK'],
 'com-rang-dua-bo':['Cơm rang dưa bò','STAPLE'],'com-rang-thap-cam':['Cơm rang thập cẩm','STAPLE'],
 'chao-ga':['Cháo gà','STAPLE'],'chao-thit-bam':['Cháo thịt băm','STAPLE'],
 'bun-cha':['Bún chả','STAPLE'],'bun-rieu-cua':['Bún riêu cua','STAPLE'],
 'che-dau-xanh':['Chè đậu xanh','DESSERT'],'che-dau-den':['Chè đậu đen','DESSERT'],
 'che-bap':['Chè bắp','DESSERT'],'che-buoi':['Chè bưởi','DESSERT'],
 'che-hat-sen':['Chè hạt sen','DESSERT'],'che-troi-nuoc':['Chè trôi nước','DESSERT'],
 'sua-chua':['Sữa chua','DESSERT'],'banh-flan':['Bánh flan','DESSERT']
};
const decode=value=>String(value).replace(/&amp;/g,'&').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/&quot;/g,'"').replace(/&#39;/g,"'").trim();
// URLs below were discovered in the provider sitemap, not synthesized from dish names.
for(const [type,slugs]of Object.entries({
 SOUP:['canh-he','canh-dua-bo','canh-rau-den','canh-nam-rom','canh-suon-chua','canh-cu-den','canh-cua-rau-day','canh-ga-nam','canh-khoai-so','canh-chua-ca-dieu-hong','cach-nau-canh-ca-chua-trung','cach-nau-canh-ngao-chua','canh-dau-phu-ca-chua','canh-cu-sen','canh-moc-thap-cam','cach-nau-canh-xuong-khoai-tay','canh-cua-rau-ngot','canh-hoa-thien-ly-nau-tom','canh-mong-toi-nau-tom-kho','canh-muop-nau-lac','canh-hen-nau-chua','canh-muop-nau-tom','canh-bau-nau-tom-kho','cach-nau-canh-cua-mong-toi','cach-nau-canh-rau-ngot-thit-bam','canh-mong-toi-nau-tom','canh-bi-xanh-nau-suon','canh-bi-do-nau-tom','canh-chua-tom'],
 SAVORY:['ca-ro-kho-to','ca-tram-kho-rieng','thit-bam-sot-ca-chua','ca-nuc-sot-ca-chua','ca-thu-sot-ca-chua','thit-vien-sot-ca-chua','dau-sot-ca-chua','cach-lam-mon-tom-rang-thit-ba-chi','cach-lam-trung-chien-thit-bam','cach-lam-suon-xao-chua-ngot'],
 VEGETABLE:['bap-cai-xao-toi','cai-thao-xao-toi','dau-bap-xao-toi','bi-do-xao-toi','bi-ngoi-xao-toi','cach-lam-rau-muong-xao-toi','cach-lam-su-su-luoc','cai-thia-xao-toi','bi-xanh-xao-toi','cach-lam-hoa-thien-ly-xao-toi'],
 SALAD:['nom-du-du-ca-rot','nom-du-du-bo-kho'],
 STAPLE:['com-rang-trung','cach-nau-chao-ga'],
 SNACK:['cach-lam-goi-cuon-tom-thit'],
 DESSERT:['che-hat-sen-dau-xanh','che-hoa-cau','che-bi-do','cach-nau-che-dau-do','cach-nau-che-khoai-deo','che-hat-sen-tuoi','che-vai']
}))for(const slug of slugs)selections[slug]=[null,type];
async function collect(){const meals=[],skipped=[];for(const [slug,[name,dishType]]of Object.entries(selections)){
 const url=`https://cookbeo.com/recipes/${slug}`;try{const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok){skipped.push({slug,status:response.status});continue;}const html=await response.text(),recipes=[];
  const walk=value=>{if(!value||typeof value!=='object')return;if(value.recipeIngredient)recipes.push(value);for(const x of Object.values(value))if(x&&typeof x==='object')Array.isArray(x)?x.forEach(walk):walk(x);};
  for(const script of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/g)){try{walk(JSON.parse(script[1]));}catch{}}
  const recipe=recipes.find(item=>Array.isArray(item.recipeIngredient)&&item.recipeIngredient.length>=2);if(!recipe){skipped.push({slug,reason:'Không có dữ liệu Recipe'});continue;}
  const actual=decode(recipe.name),normalize=s=>s.normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  // A redirected or similarly named recipe is recorded for review, never mislabeled automatically.
  if(name&&normalize(actual)!==normalize(name)){skipped.push({slug,reason:'Tên nguồn khác tên tuyển chọn',actual});continue;}
  if(meals.some(item=>normalize(item.name)===normalize(actual))){skipped.push({slug,reason:'Trùng tên món đã tuyển chọn'});continue;}
  meals.push({slug:'viet-'+slug,name:actual,cuisine:'VIETNAMESE',dishType,sourceUrl:url,imageUrl:Array.isArray(recipe.image)?recipe.image[0]:recipe.image,rawIngredients:recipe.recipeIngredient.map(decode),sourceYield:recipe.recipeYield||null});console.log(actual);
 }catch(error){skipped.push({slug,reason:error.message});}}
 const output={provider:'Cookbeo',source:'https://cookbeo.com',fetchedAt:new Date().toISOString(),recipes:meals,skipped};await fs.mkdir(path.resolve(__dirname,'../database/catalog'),{recursive:true});await fs.writeFile(path.resolve(__dirname,'../database/catalog/vietnamese-source.json'),JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify({found:meals.length,skipped},null,2));}
collect().catch(error=>{console.error(error);process.exitCode=1;});
