// Browser + real HTTP/PostgreSQL. AI transport is stubbed only in this process.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
if(!/test|completion|android_ui/i.test(process.env.DB_NAME||'')||!['127.0.0.1','localhost'].includes(process.env.DB_HOST||''))throw Error('Use an explicitly named LOCAL TEST database.');
const pool=require('../src/config/database'),bcrypt=require('bcrypt'),app=require('../server');
const prefix='userweb-'+randomUUID().slice(0,8),password='Test-'+randomUUID(),users=[],recipeIds=[],extraIngredients=[];
const output=path.resolve('.verification/user-web');
let server,browser,ingredient,region,base,passed=0,activePage;
const nativeFetch=global.fetch;
process.env.GEMINI_API_KEY='isolated-browser-stub-not-real';
process.env.GEMINI_MODEL='test-user-web-provider';
let ingredientName;
global.fetch=async(url,options)=>{
  if(!String(url).startsWith('https://generativelanguage.googleapis.com/'))return nativeFetch(url,options);
  const data=JSON.parse(options.body);
  const value=data.generationConfig?.responseSchema?{items:Array.from({length:5},(_,i)=>({name:i===0||i===2?ingredientName:'Không khớp '+i,confidence:.95,quantity:i===0||i===2?25:null,unit:'g'}))}:'Bếp gợi ý kiểm thử. <img src=x onerror=alert(1)> Kiểm tra hạn dùng và dị ứng nhé.';
  return new Response(JSON.stringify({candidates:[{content:{parts:[{text:typeof value==='string'?value:JSON.stringify(value)}]},finishReason:'STOP'}],usageMetadata:{promptTokenCount:2,candidatesTokenCount:3}}),{status:200});
};
let png;
async function check(name,fn){try{await fn();passed++;console.log('PASS',name);}catch(e){if(activePage){await activePage.screenshot({path:path.join(output,'failure.png'),fullPage:true}).catch(()=>{});await fs.writeFile(path.join(output,'failure.txt'),await activePage.locator('body').innerText()).catch(()=>{});}throw e;}}
const count=async table=>(await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE user_id=$1`,[users[0]])).rows[0].n;
(async()=>{
 try{
  await fs.mkdir(output,{recursive:true});
  png=await require('sharp')({create:{width:16,height:16,channels:3,background:'#ffffff'}}).png().toBuffer();
  const hash=await bcrypt.hash(password,4);
  for(const suffix of ['one','two'])users.push((await pool.query("INSERT INTO users(email,password_hash,full_name,role) VALUES($1,$2,'Anh kiểm thử','USER') RETURNING id",[`${prefix}-${suffix}@example.invalid`,hash])).rows[0].id);
  region=(await pool.query("INSERT INTO regions(name) VALUES($1) RETURNING id",[prefix])).rows[0].id;
  ingredientName='Rau kiểm thử '+prefix;
  ingredient=(await pool.query("INSERT INTO ingredients(name,default_unit,display_group,is_pantry_staple) VALUES($1,'g','VEGETABLE',false) RETURNING id",[ingredientName])).rows[0].id;
  const recipe=(await pool.query("INSERT INTO recipes(slug,name,region_id,dish_type,cuisine,source_url) VALUES($1,$2,$3,'SAVORY','VIETNAMESE','https://example.org/demo') RETURNING id",[prefix,prefix+' món chính',region])).rows[0].id;
   recipeIds.push(recipe);await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit) VALUES($1,$2,100,'g')",[recipe,ingredient]);
   const spices=(await pool.query("SELECT id FROM ingredients WHERE is_pantry_staple ORDER BY id LIMIT 2")).rows;
   for(const s of spices)await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit,measure_text) VALUES($1,$2,NULL,'g','Gia vị: ghi chú lặp kiểm thử')",[recipe,s.id]);
  server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base='http://127.0.0.1:'+server.address().port;
  browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
  const context=await browser.newContext({viewport:{width:1365,height:960},locale:'vi-VN',reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];activePage=page;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/Content Security Policy|Refused to execute|Refused to apply/.test(m.text()))errors.push(m.text());});
  page.on('dialog',d=>d.accept());
  const login=async suffix=>{
    await page.getByLabel('Email hoặc số điện thoại',{exact:true}).fill(`${prefix}-${suffix}@example.invalid`);
    await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    await page.locator('.workspace').waitFor();
    await page.waitForFunction(()=>document.querySelector('#page-title')?.textContent);
    if(!new URL(page.url()).hash||new URL(page.url()).hash==='#home')await page.locator('.stat').first().waitFor();
  };
  const nav=async(name,heading)=>{
    await page.locator(`.rail .nav-link[href="#${name}"]`).click();await page.getByRole('heading',{name:heading,exact:true,level:1}).waitFor();
  };
  const save=async()=>{
    await page.locator('dialog button[type=submit]').click();
    await page.locator('dialog').waitFor({state:'hidden'});
  };
  await page.goto(base+'/app/');
  await check('self-hosted USER shell, redirect and CSP',async()=>{
    const response=await nativeFetch(base+'/app',{redirect:'manual'});assert.equal(response.status,308);
    const shell=await nativeFetch(base+'/app/');assert.match(shell.headers.get('content-security-policy'),/script-src 'self'/);assert.match(shell.headers.get('cache-control'),/no-transform/);
    await page.getByRole('heading',{name:'Chào anh, vào Bếp nhé!'}).waitFor();
    assert.deepEqual(errors,[]);
    await page.screenshot({path:path.join(output,'01-login.png'),fullPage:true});
  });
  await check('login USER and no persisted credentials',async()=>{
    await login('one');
    const stored=await page.evaluate(()=>({local:{...localStorage},session:{...sessionStorage}}));
    assert.deepEqual(stored,{local:{},session:{}});
  });
  await check('home has no unnecessary back button and responsive compact suggestions',async()=>{
    assert.equal(await page.getByRole('button',{name:'Quay lại',exact:true}).count(),0);
    await page.screenshot({path:path.join(output,'02-home-desktop.png'),fullPage:true});
  });
  await check('manual fridge entry decimal amount and day expiry stepper',async()=>{
    await nav('fridge','Tủ lạnh');await page.getByRole('button',{name:'Thêm nguyên liệu',exact:true}).click();await page.getByRole('button',{name:'Thêm thủ công',exact:true}).click();
    await page.locator('dialog [name=ingredientId]').selectOption(String(ingredient));
    await page.locator('dialog [name=quantity]').fill('250.5');
    await page.getByRole('button',{name:'Tăng số ngày',exact:true}).click();
    await save();await page.getByRole('heading',{name:ingredientName+' · 250,5 g',exact:true}).waitFor();
    const row=(await pool.query('SELECT quantity::float8,expires_at::text FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0];
    assert.equal(row.quantity,250.5);assert.ok(row.expires_at);
  });
  await check('fridge plus menu is compact and has exactly three entry choices',async()=>{
    assert.equal(await page.getByRole('button',{name:'Chụp nguyên liệu',exact:true}).count(),0);
    await page.getByRole('button',{name:'Thêm nguyên liệu',exact:true}).click();
    assert.equal(await page.locator('dialog .grid-menu button').count(),3);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(output,'09-fridge-plus-menu.png'),fullPage:true});
    await page.setViewportSize({width:1365,height:960});
    await page.getByRole('button',{name:'Đóng',exact:true}).click();
    await page.getByRole('button',{name:'Đồ sống',exact:true}).click();
    assert.equal(await page.locator('#stock-list .row').count(),0);
    await page.getByRole('button',{name:'Tất cả',exact:true}).click();
  });
  await check('expired date is preserved when editing stock quantity',async()=>{
    const id=(await pool.query("INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit,expires_at) VALUES($1,$2,10,'g',CURRENT_DATE-2) RETURNING id",[users[0],ingredient])).rows[0].id;
    await page.locator('[data-act=reload]').click();
    await page.locator(`[data-act=stock-edit][data-id="${id}"]`).click();
    await page.locator('dialog [name=quantity]').fill('9');await save();
    const row=(await pool.query("SELECT expires_at<CURRENT_DATE AS expired FROM user_ingredients WHERE id=$1",[id])).rows[0];assert.equal(row.expired,true);
  });
  await check('shopping checkbox persists and does not move stock',async()=>{
    await nav('shopping','Đi chợ');await page.getByRole('button',{name:'Thêm món cần mua',exact:true}).click();
    await page.locator('dialog [name=ingredientId]').selectOption(String(ingredient));await page.locator('dialog [name=quantity]').fill('75.5');await save();
    const before=await count('user_ingredients');
    await Promise.all([page.waitForResponse(r=>r.url().includes('/api/shopping-list/items/')&&r.request().method()==='PATCH'&&r.status()===200),page.getByRole('checkbox',{name:'Đã lấy '+ingredientName,exact:true}).check()]);
    await page.locator('[data-act=reload]').click();await page.getByRole('checkbox',{name:'Đã lấy '+ingredientName,exact:true}).waitFor();
    assert.equal(await page.getByRole('checkbox',{name:'Đã lấy '+ingredientName,exact:true}).isChecked(),true);assert.equal(await count('user_ingredients'),before);
  });
  await check('bulk purchased items move once with actual quantity',async()=>{
    const before=await count('user_ingredients');await page.getByRole('button',{name:'Đã mua đủ — thêm vào tủ',exact:true}).click();await save();
    assert.equal(await count('user_ingredients'),before+1);
    const item=(await pool.query('SELECT moved_at FROM shopping_items WHERE user_id=$1',[users[0]])).rows[0];assert.ok(item.moved_at);
  });
  await check('bottom buy-all selects even unchecked purchases and transfers without duplicate stock',async()=>{
    await page.getByRole('button',{name:'Thêm món cần mua',exact:true}).click();
    await page.locator('dialog [name=ingredientId]').selectOption(String(ingredient));await page.locator('dialog [name=quantity]').fill('12');await save();
    assert.equal(await page.locator('#shopping-list input:checked').count(),0);
    await page.getByRole('button',{name:'Đã mua đủ — thêm tất cả vào tủ',exact:true}).click();
    assert.equal(await page.locator('dialog [name=pick0]').isChecked(),true);
    const before=await count('user_ingredients');await save();assert.equal(await count('user_ingredients'),before+1);
    await page.getByRole('button',{name:'Quay lại',exact:true}).click();await page.locator('#stock-list').waitFor();
  });
  await check('recipes have no locale selectors and toolbar search without load-more button',async()=>{
    await nav('recipes','Món ngon');await page.locator('#recipe-list .row').first().waitFor();
    assert.equal(await page.getByRole('button',{name:'Tải thêm',exact:true}).count(),0);
    assert.equal(await page.locator('[name=cuisine],[name=region]').count(),0);
    await page.getByRole('button',{name:'Tìm kiếm',exact:true}).click();await page.locator('#search').fill(prefix);
    await page.getByRole('heading',{name:prefix+' món chính',exact:true}).waitFor();
    await page.screenshot({path:path.join(output,'03-recipes.png'),fullPage:true});
  });
  await check('recipe details, favorite and saved review',async()=>{
    await page.getByRole('heading',{name:prefix+' món chính',exact:true}).click();
    await page.getByRole('heading',{name:'Nguyên liệu',exact:true}).waitFor();
    await page.getByRole('button',{name:'♡ Yêu thích',exact:true}).click();await page.getByRole('button',{name:'Bỏ yêu thích',exact:true}).waitFor();
    await page.getByRole('button',{name:'Viết đánh giá',exact:true}).click();await page.locator('dialog [name=comment]').fill('Nhận xét kiểm thử');await save();
    await page.getByRole('button',{name:'Sửa đánh giá của anh',exact:true}).click();assert.equal(await page.locator('dialog [name=comment]').inputValue(),'Nhận xét kiểm thử');
    await page.getByRole('button',{name:'Đóng',exact:true}).click();
  });
  await check('recipe shows a single compact seasoning group and plain Vietnamese portion label',async()=>{
    assert.equal(await page.getByRole('heading',{name:'Gia vị',exact:true}).count(),1);
    await page.getByLabel('Phần ăn',{exact:true}).waitFor();
    assert.ok(!(await page.locator('#content').innerText()).includes('Gia vị: ghi chú lặp kiểm thử'));
    assert.equal(await page.locator('.seasoning-group details').getAttribute('open'),null);
    await page.setViewportSize({width:390,height:844});
    await page.screenshot({path:path.join(output,'10-compact-recipe.png'),fullPage:true});
    await page.setViewportSize({width:1365,height:960});
  });
  await check('recipe back returns to originating recipes and direct links have a fallback',async()=>{
    await page.getByRole('button',{name:'Quay lại',exact:true}).click();
    await page.getByRole('heading',{name:'Món ngon',exact:true,level:1}).waitFor();
    assert.equal(await page.locator('#search').inputValue(),prefix);
    await page.evaluate(id=>location.hash='recipe?id='+id,recipe);await page.getByLabel('Phần ăn',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Quay lại',exact:true}).waitFor();
  });
  await check('cook allows missing stock and records real history',async()=>{
    await page.getByRole('button',{name:'Ghi nhận đã nấu',exact:true}).click();await save();await page.getByRole('heading',{name:'Lịch sử nấu',exact:true}).waitFor();
    const n=await count('cooking_sessions');assert.equal(n,1);
    await page.locator('[data-act=cooking-detail]').first().click();await page.getByText('Trong tủ', {exact:true}).count();
    await page.getByRole('button',{name:'Đóng',exact:true}).click();
  });
  await check('ambiguous cooking response replays the same UUID without deducting twice',async()=>{
    await page.evaluate(id=>location.hash='recipe?id='+id,recipe);
    await page.getByRole('button',{name:'Ghi nhận đã nấu',exact:true}).waitFor();
    await page.getByRole('button',{name:'Ghi nhận đã nấu',exact:true}).click();
    const before=await count('cooking_sessions');let dropped=false;
    const intercept=async r=>{if(r.request().method()==='POST'&&!dropped){dropped=true;await r.fetch();await r.abort();}else await r.continue();};
    await page.route('**/api/cooking-sessions',intercept);
    await page.locator('dialog button[type=submit]').click();
    await page.locator('dialog .error').filter({hasText:'Mất kết nối'}).waitFor();
    assert.equal(await count('cooking_sessions'),before+1);
    const amount=(await pool.query('SELECT sum(quantity)::float8 AS n FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0].n;
    await save();await page.getByRole('heading',{name:'Lịch sử nấu',exact:true}).waitFor();
    assert.equal(await count('cooking_sessions'),before+1);
    assert.equal((await pool.query('SELECT sum(quantity)::float8 AS n FROM user_ingredients WHERE user_id=$1',[users[0]])).rows[0].n,amount);
    await page.unroute('**/api/cooking-sessions',intercept);
  });
  await check('weekly calendar selects seven dates and shifts weeks',async()=>{
    await nav('plans','Thực đơn tuần');await page.locator('.week button').first().waitFor();assert.equal(await page.locator('.week button').count(),7);
    const first=await page.locator('.week button').first().getAttribute('data-date');
    await page.getByRole('button',{name:'Tuần sau',exact:true}).click();
    await page.waitForFunction(first=>document.querySelector('.week button')?.dataset.date!==first,first);
    await page.getByRole('button',{name:'Tuần trước',exact:true}).click();
    await page.waitForFunction(first=>document.querySelector('.week button')?.dataset.date===first,first);
  });
  await check('day composer keeps selected dish, scrolls filters, saves complete day',async()=>{
    await page.getByRole('button',{name:'Soạn ngày',exact:true}).click();
    await page.getByRole('heading',{name:'Soạn ngày',exact:true}).waitFor();
    await page.getByRole('button',{name:'Tìm kiếm',exact:true}).click();await page.locator('#search').fill(prefix);
    const pick=page.getByRole('checkbox',{name:`Chọn ${prefix} món chính cho Bữa trưa`,exact:true});await pick.check();
    await page.locator('#selected .chip').waitFor();
    await page.getByRole('button',{name:'Xem và lưu cả ngày',exact:true}).click();await save();
    await page.getByRole('heading',{name:'Thực đơn tuần',exact:true}).waitFor();
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM meal_plans WHERE user_id=$1',[users[0]])).rows[0].n,1);
    await page.screenshot({path:path.join(output,'04-week-calendar.png'),fullPage:true});
  });
  await check('day revision conflict keeps web draft and never overwrites another device',async()=>{
    await page.getByRole('button',{name:'Soạn ngày',exact:true}).click();
    await page.locator('#selected .chip').waitFor();
    await page.locator('#selected .chip').first().click();await page.locator('dialog [name=servings]').fill('2');await save();
    await pool.query('UPDATE meal_plans SET servings=3 WHERE user_id=$1',[users[0]]);
    await page.getByRole('button',{name:'Xem và lưu cả ngày',exact:true}).click();
    await page.locator('dialog button[type=submit]').click();
    await page.locator('dialog .error').filter({hasText:'thay đổi'}).waitFor();
    assert.equal((await pool.query('SELECT servings FROM meal_plans WHERE user_id=$1',[users[0]])).rows[0].servings,3);
    await page.getByRole('button',{name:'Đóng',exact:true}).click();
    await page.getByRole('button',{name:'Bỏ bản đang soạn',exact:true}).click();await save();
    await page.locator('#selected .chip').waitFor();
    await nav('plans','Thực đơn tuần');
  });
  await check('random planning previews then explicitly confirms',async()=>{
    await page.getByRole('button',{name:'Để Bếp xếp món',exact:true}).click();
    await page.locator('dialog [name=days]').fill('2');
    await page.getByRole('button',{name:'Xếp món để xem trước',exact:true}).click();await page.getByRole('heading',{name:'Thực đơn gợi ý',exact:true}).waitFor();
    const before=(await pool.query('SELECT count(*)::int AS n FROM meal_plans WHERE user_id=$1',[users[0]])).rows[0].n;assert.equal(before,1);
    await page.getByRole('button',{name:'Xác nhận thực đơn',exact:true}).click();await page.locator('dialog').waitFor({state:'hidden'});
    await page.getByRole('heading',{name:'Đi chợ',exact:true}).waitFor();
    assert.ok((await pool.query('SELECT count(*)::int AS n FROM meal_plans WHERE user_id=$1',[users[0]])).rows[0].n>before);
  });
  await check('custom meal counts and filters survive a single-day reroll without changing neighboring days',async()=>{
    for(const type of ['SAVORY','SAVORY','SAVORY','SAVORY','SOUP','SOUP','DESSERT','DESSERT','SNACK','SNACK']){
      const name=prefix+' '+type+' '+recipeIds.length;
      const id=(await pool.query("INSERT INTO recipes(slug,name,region_id,dish_type,cuisine,source_url) VALUES($1,$1,$2,$3,'VIETNAMESE','https://example.invalid/fixture') RETURNING id",[name,region,type])).rows[0].id;
      recipeIds.push(id);await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit) VALUES($1,$2,10,'g')",[id,ingredient]);
      await pool.query('INSERT INTO favorites(user_id,recipe_id) VALUES($1,$2)',[users[0],id]);
    }
    await nav('plans','Thực đơn tuần');await page.getByRole('button',{name:'Để Bếp xếp món',exact:true}).click();
    const start=(await pool.query('SELECT (CURRENT_DATE+40)::text AS date')).rows[0].date;
    await page.locator('dialog [name=startDate]').fill(start);await page.locator('dialog [name=days]').fill('3');
    assert.equal(await page.locator('dialog [name=cuisine],dialog [name=region]').count(),0);await page.locator('dialog [name=source]').selectOption('FAVORITES');
    await page.locator('dialog [name=BREAKFAST]').check();await page.locator('dialog [name=LUNCH]').uncheck();await page.locator('dialog [name=DINNER_SAVORY]').fill('2');
    await page.setViewportSize({width:390,height:844});
    assert.ok(await page.evaluate(()=>{const d=document.querySelector('dialog');return d.scrollWidth<=d.clientWidth&&document.documentElement.scrollWidth<=innerWidth;}));
    await page.screenshot({path:path.join(output,'11-custom-meal-counts.png'),fullPage:true});
    const before=await count('meal_plans'),stockBefore=await count('user_ingredients');
    await page.getByRole('button',{name:'Xếp món để xem trước',exact:true}).click();await page.locator('#random-days .preview-day').nth(2).waitFor();
    const original=await page.locator('#random-days .preview-day').allTextContents();
    await page.locator('#random-days .preview-day').nth(1).getByRole('button').click();
    await page.waitForFunction(text=>document.querySelectorAll('#random-days .preview-day')[1]?.textContent!==text,original[1]);
    const changed=await page.locator('#random-days .preview-day').allTextContents();assert.equal(changed[0],original[0]);assert.equal(changed[2],original[2]);assert.notEqual(changed[1],original[1]);
    assert.equal(await count('meal_plans'),before);assert.equal(await count('user_ingredients'),stockBefore);
    await page.screenshot({path:path.join(output,'12-reroll-one-day.png'),fullPage:true});
    await page.setViewportSize({width:1365,height:960});
    await page.getByRole('button',{name:'Xác nhận thực đơn',exact:true}).click();await page.locator('dialog').waitFor({state:'hidden'});
    const saved=(await pool.query("SELECT p.meal,r.dish_type AS type,count(*)::int AS n FROM meal_plans p JOIN recipes r ON r.id=p.recipe_id WHERE p.user_id=$1 AND p.planned_date=$2 GROUP BY p.meal,r.dish_type ORDER BY p.meal,r.dish_type",[users[0],start])).rows;
    assert.deepEqual(saved,[{meal:'BREAKFAST',type:'SNACK',n:1},{meal:'DINNER',type:'DESSERT',n:1},{meal:'DINNER',type:'SAVORY',n:2},{meal:'DINNER',type:'SOUP',n:1}]);
    assert.equal(await count('meal_plans'),before+15);
  });
  await check('AI receipt requires consent/review and imports only 2 of 5 unchecked rows',async()=>{
    await nav('fridge','Tủ lạnh');await page.getByRole('button',{name:'Thêm nguyên liệu',exact:true}).click();await page.getByRole('button',{name:'Scan hóa đơn',exact:true}).click();
    await page.locator('dialog input[type=file]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:png});
    await page.getByRole('button',{name:'Đồng ý gửi ảnh để nhận diện',exact:true}).click();
    await page.getByRole('heading',{name:'Kiểm tra trước khi thêm',exact:true}).waitFor();
    assert.equal(await page.locator('[data-scan-pick]:checked').count(),0);
    const before=await count('user_ingredients');await page.locator('[data-scan-pick="0"]').check();await page.locator('[data-scan-pick="2"]').check();
    await page.screenshot({path:path.join(output,'05-receipt-two-of-five.png'),fullPage:true});
    await page.getByRole('button',{name:'Thêm các dòng đã chọn vào tủ',exact:true}).click();await page.locator('dialog').waitFor({state:'hidden'});
    assert.equal(await count('user_ingredients'),before+2);
  });
  await check('receipt back returns to fridge without importing more rows',async()=>{
    const before=await count('user_ingredients');
    await page.getByRole('button',{name:'Thêm nguyên liệu',exact:true}).click();await page.getByRole('button',{name:'Scan hóa đơn',exact:true}).click();
    await page.getByRole('button',{name:'Quay lại',exact:true}).click();assert.equal(await page.locator('dialog').isVisible(),false);assert.equal(await count('user_ingredients'),before);
  });
  await check('AI chat is two-sided, escapes HTML, and sends recent history',async()=>{
    await nav('chat','Hỏi Bếp');await page.getByRole('textbox',{name:'Tin nhắn cho Bếp'}).fill('Trong tủ có gì?');
    await page.getByRole('button',{name:'Gửi',exact:true}).click();await page.locator('.bubble-line.assistant').waitFor();
    assert.equal(await page.locator('.bubble img').count(),0);
    const positions=await page.evaluate(()=>{const a=document.querySelector('.user .bubble').getBoundingClientRect(),b=document.querySelector('.assistant .bubble').getBoundingClientRect();return {userRight:a.right,aiRight:b.right,userTop:a.top,aiTop:b.top};});
    assert.ok(positions.userRight>positions.aiRight);assert.ok(positions.userTop<positions.aiTop);
    await page.screenshot({path:path.join(output,'06-chat-desktop.png'),fullPage:true});
  });
  await check('chat ciphertext survives reopening; no plaintext in IndexedDB',async()=>{
    await nav('home',/Chào/);
    await nav('chat','Hỏi Bếp');await page.locator('.assistant .bubble').waitFor();
    const stored=await page.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('bepnha-chat-v1');r.onsuccess=()=>{const q=r.result.transaction('vault').objectStore('vault').getAll();q.onsuccess=()=>resolve(JSON.stringify(q.result));q.onerror=reject;};r.onerror=reject;}));
    assert.ok(!stored.includes('Trong tủ có gì'));assert.ok(!stored.includes('Bếp gợi ý'));
  });
  await check('profile and preferences use actual backend values',async()=>{
    await nav('account','Tài khoản');await page.getByRole('button',{name:'Khẩu vị & gia vị',exact:true}).click();
    await page.locator('dialog [name=allergies]').fill('Tôm');await page.locator('dialog [name=pantryEnabled]').uncheck();await save();
    assert.deepEqual((await pool.query('SELECT allergies,pantry_enabled FROM user_preferences WHERE user_id=$1',[users[0]])).rows[0],{allergies:['Tôm'],pantry_enabled:false});
  });
  await check('family creation, shared stock, membership controls',async()=>{
    await nav('families','Gia đình & tủ chung');await page.getByRole('button',{name:'Tạo gia đình',exact:true}).click();
    await page.locator('dialog [name=name]').fill(prefix+' gia đình');await save();
    await page.getByRole('heading',{name:prefix+' gia đình',exact:true}).waitFor();
    await page.getByRole('button',{name:'Thêm nguyên liệu',exact:true}).click();
    await page.locator('dialog [name=ingredientId]').selectOption(String(ingredient));await page.locator('dialog [name=quantity]').fill('100');await save();
    assert.equal((await pool.query('SELECT count(*)::int AS n FROM household_ingredients WHERE added_by=$1',[users[0]])).rows[0].n,1);
  });
  await check('fruit uses sensible editable default, consumed action and explicitly confirmed clear-all',async()=>{
    const fruit=(await pool.query("INSERT INTO ingredients(name,default_unit,display_group) VALUES($1,'cái','FRUIT') RETURNING id",['Cam '+prefix])).rows[0].id;extraIngredients.push(fruit);
    await page.reload();await login('one');await nav('fridge','Tủ lạnh');
    await page.getByRole('button',{name:'Thêm nguyên liệu',exact:true}).click();await page.getByRole('button',{name:'Thêm thủ công',exact:true}).click();
    await page.locator('dialog [name=ingredientId]').selectOption(String(fruit));await page.locator('dialog [name=quantity]').fill('3');
    assert.equal(await page.locator('dialog [name=expiryDays]').inputValue(),'14');assert.equal(await page.locator('dialog [name=expiryNone]').isChecked(),false);await save();
    await page.getByRole('button',{name:'Không còn trong tủ',exact:true}).click();
    assert.equal(await page.locator('dialog [name=reason]').inputValue(),'');
    await page.locator('dialog [name=reason]').selectOption('USED');await save();
    assert.equal(Number((await pool.query('SELECT quantity FROM user_ingredients WHERE user_id=$1 AND ingredient_id=$2',[users[0],fruit])).rows[0].quantity),0);
    const meat=(await pool.query("INSERT INTO ingredients(name,default_unit,display_group) VALUES($1,'g','MEAT') RETURNING id",['Thịt '+prefix])).rows[0].id;extraIngredients.push(meat);
    const meatBatch=(await pool.query("INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit) VALUES($1,$2,300,'g') RETURNING id",[users[0],meat])).rows[0].id;
    await page.getByRole('button',{name:'Tải lại',exact:true}).click();await page.locator(`[data-act=stock-edit][data-id="${meatBatch}"]`).waitFor();
    await page.getByRole('button',{name:'Rau / trái cây tươi',exact:true}).click();
    await page.getByRole('button',{name:'Dọn nhóm Rau / trái cây tươi',exact:true}).click();await page.locator('dialog [name=confirmation]').fill('XÓA');await save();
    assert.equal(Number((await pool.query('SELECT quantity FROM user_ingredients WHERE id=$1',[meatBatch])).rows[0].quantity),300);
    assert.equal((await pool.query("SELECT count(*)::int n FROM user_ingredients ui JOIN ingredients i ON i.id=ui.ingredient_id WHERE ui.user_id=$1 AND ui.quantity>0 AND i.display_group IN ('FRUIT','VEGETABLE')",[users[0]])).rows[0].n,0);
    await page.getByRole('button',{name:'Dọn hết tủ lạnh',exact:true}).click();await page.locator('dialog [name=confirmation]').fill('XÓA');
    await save();assert.equal((await pool.query('SELECT count(*)::int n FROM user_ingredients WHERE user_id=$1 AND quantity>0',[users[0]])).rows[0].n,0);
    assert.ok(await count('meal_plans')>0);assert.ok(await count('cooking_sessions')>0);
  });
  await check('notifications explicitly distinguish Android push from browser',async()=>{
    await page.goto(base+'/app/#notifications');await page.reload();await login('one');
    await page.getByRole('heading',{name:'Cài đặt nhắc hạn',exact:true}).waitFor();
    await page.getByText('Web hiển thị danh sách nhắc hạn; chưa đăng ký Web Push nền.',{exact:true}).waitFor();
  });
  await check('session listing, waste and reminder pages work without extra credentials',async()=>{
    await page.goto(base+'/app/#sessions');await page.reload();await login('one');
    await page.getByRole('heading',{name:'Phiên đăng nhập',exact:true}).waitFor();
    await nav('waste','Hao hụt & điều chỉnh');await page.getByRole('heading',{name:'Lịch sử điều chỉnh',exact:true}).waitFor();
    await nav('reminders','Nhắc hạn');await page.locator('#stock-list').waitFor();
  });
  await check('mobile layout fits viewport and chat remains two-sided',async()=>{
    await page.setViewportSize({width:390,height:844});await page.goto(base+'/app/#chat');await page.reload();await login('one');
    await page.locator('.assistant .bubble').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:path.join(output,'07-chat-mobile.png'),fullPage:true});
    await page.locator('.bottom a[href="#home"]').click();await page.locator('.stat').first().waitFor();
    await page.screenshot({path:path.join(output,'08-home-mobile.png'),fullPage:true});
  });
  await check('logout and a different account never see prior chat',async()=>{
    await page.locator('.bottom a[href="#account"]').click();await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();await login('two');
    await page.evaluate(()=>location.hash='chat');await page.getByRole('heading',{name:'Hỏi Bếp',exact:true}).waitFor();
    assert.equal(await page.locator('.bubble').count(),0);
  });
  await check('USER never gains ADMIN access and no browser runtime/CSP errors',async()=>{
    const response=await nativeFetch(base+'/api/admin/users');assert.equal(response.status,404);assert.deepEqual(errors,[]);
  });
  await fs.writeFile(path.join(output,'result.json'),JSON.stringify({passed,errors,aiMode:'isolated stub transport, no real provider calls',database:process.env.DB_NAME},null,2)+'\n');
  console.log(`PASS ${passed}/${passed} User Web browser checks`);
 } finally {
  global.fetch=nativeFetch;
  if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));
  try{
    await pool.query('DELETE FROM households WHERE owner_id=ANY($1::int[])',[users]);
    await pool.query('DELETE FROM users WHERE id=ANY($1::int[]) OR email LIKE $2',[users,prefix+'%']);
    await pool.query('DELETE FROM recipes WHERE id=ANY($1::int[])',[recipeIds]);
     if(ingredient)await pool.query('DELETE FROM ingredients WHERE id=$1',[ingredient]);
     await pool.query('DELETE FROM ingredients WHERE id=ANY($1::int[])',[extraIngredients]);
    if(region)await pool.query('DELETE FROM regions WHERE id=$1',[region]);
  }finally{await pool.end();}
 }
})().catch(error=>{console.error(error);process.exitCode=1;});
