const {test}=require('node:test'),assert=require('node:assert/strict');
const display=import('../src/user-web/food-display.mjs');
test('Compact recipe groups seasoning once, keeps real main quantities and escapes names',async()=>{
 const {ingredientRows}=await display;
 const html=ingredientRows([{name:'Thịt ba chỉ',quantity:300,unit:'g',availableQuantity:100},{name:'Muối',quantity:null,measureText:'Gia vị: muối, đường',assumedPantry:true},{name:'Tỏi <img>',quantity:5,unit:'g',availableQuantity:0}],2);
 assert.equal((html.match(/<h3>Gia vị<\/h3>/g)||[]).length,1);assert.match(html,/600 g/);assert.match(html,/10 g/);
 assert.ok(!html.includes('Gia vị: muối, đường'));assert.ok(!html.includes('<img>'));assert.match(html,/Tỏi &lt;img&gt;/);
});
test('Stock grouping does not label all fresh food as raw meat or all staples as spice',async()=>{
 const {stockGroup}=await display;
 assert.equal(stockGroup({name:'Tôm',display_group:'SEAFOOD'}),'RAW');
 assert.equal(stockGroup({name:'Cam',display_group:'FRUIT'}),'FRESH');
 assert.equal(stockGroup({name:'Gạo',display_group:'STAPLE'}),'DRY');
 assert.equal(stockGroup({name:'Muối',display_group:'STAPLE'}),'SEASONING');
});
test('Suggested storage distinguishes raw poultry, whole red meat, citrus and fresh spices',async()=>{
 const {storageSuggestion:s}=await display;
 for(const [name,display_group,days] of [['Thịt gà','MEAT',1],['Thịt ba chỉ','MEAT',3],['Thịt băm','MEAT',1],['Tôm','SEAFOOD',1],['Cam','FRUIT',14],['Cam đã bóc','FRUIT',2],['Rau cải','VEGETABLE',2],['Tỏi','STAPLE',2],['Bột ớt','STAPLE',180]])assert.equal(s({name,display_group}).days,days,name);
 for(const name of ['Dầu hào','Nước mắm','Tôm đông lạnh','Nước ép cam'])assert.equal(s({name}).days,null,name);
});
test('Planner counts validate limits while legacy Android settings retain their defaults',()=>{
 const {settings,coursesFor}=require('../src/modules/planning/randomPlanController');
 const base={startDate:'2099-01-01',days:1,meals:['DINNER'],mode:'ANY'};
 assert.equal(coursesFor(settings(base),'DINNER').length,3);
 const config=settings({...base,cuisine:'INTERNATIONAL',source:'FAVORITES',regionIds:[1],mealCourses:{DINNER:{SAVORY:2,SOUP:1,DESSERT:1}}});
 assert.deepEqual(coursesFor(config,'DINNER'),[['SAVORY'],['SAVORY'],['SOUP'],['DESSERT']]);
 for(const mealCourses of [{DINNER:{SAVORY:-1}},{DINNER:{SAVORY:1.2}},{DINNER:{SAVORY:0}},{DINNER:{SAVORY:4,SOUP:4,DESSERT:4,STAPLE:1}},{DINNER:{BAD:1}}])assert.throws(()=>settings({...base,mealCourses}));
});
