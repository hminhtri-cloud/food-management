// Real HTTP + isolated PostgreSQL browser journeys; never production credentials.
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require('playwright');
if(!/test|completion|android_ui/i.test(process.env.DB_NAME||'')||!['127.0.0.1','localhost'].includes(process.env.DB_HOST||'')){
  throw new Error('Set an explicitly named local test database before running browser tests');
}
const pool=require('../src/config/database'),bcrypt=require('bcrypt'),app=require('../admin-server');
const prefix=`web-${randomUUID().slice(0,8)}`,password=`Web-test-${randomUUID()}`,users=[];
const output=path.resolve('.verification/admin-web');
let server,browser,region,category,ingredient,fixtureRecipe;
let assertions=0;
async function check(label,fn){await fn();assertions++;console.log('PASS',label);}
(async()=>{
  await fs.mkdir(output,{recursive:true});
  try {
    const hash=await bcrypt.hash(password,4);
    for(const role of ['ADMIN','USER'])users.push((await pool.query("INSERT INTO users(email,password_hash,full_name,role) VALUES($1,$2,$3,$4) RETURNING id",[`${prefix}-${role}@example.invalid`,hash,role==='ADMIN'?'Quản trị kiểm thử':'Người dùng kiểm thử',role])).rows[0].id);
    region=(await pool.query('INSERT INTO regions(name) VALUES($1) RETURNING id',[prefix+'-source'])).rows[0].id;
    ingredient=(await pool.query("INSERT INTO ingredients(name,default_unit) VALUES($1,'g') RETURNING id",[prefix+'-sample'])).rows[0].id;
    fixtureRecipe=(await pool.query("INSERT INTO recipes(slug,name,region_id,source_url) VALUES($1,$2,$3,'https://example.com/recipe') RETURNING id",[prefix+'-sample',prefix+'-sample',region])).rows[0].id;
    await pool.query("INSERT INTO recipe_ingredients(recipe_id,ingredient_id,quantity,unit) VALUES($1,$2,10,'g')",[fixtureRecipe,ingredient]);
    await pool.query('INSERT INTO recipe_reviews(user_id,recipe_id,rating,comment) VALUES($1,$2,4,$3)',[users[1],fixtureRecipe,prefix+' đánh giá kiểm thử']);
    server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));
    const base=`http://127.0.0.1:${server.address().port}`;
    browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{})});
    const context=await browser.newContext({viewport:{width:1440,height:1050},locale:'vi-VN',reducedMotion:'reduce'});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{if(/Content Security Policy|Refused to execute|Refused to apply/.test(message.text()))errors.push(message.text());});
    const login=async role=>{
      await page.getByLabel('Email hoặc số điện thoại',{exact:true}).fill(`${prefix}-${role}@example.invalid`);
      await page.getByLabel('Mật khẩu',{exact:true}).fill(password);
      await page.getByRole('button',{name:'Đăng nhập',exact:true}).click();
    };
    const nav=async name=>{await page.getByRole('link',{name,exact:true}).first().click();await page.getByRole('heading',{name,exact:true,level:1}).waitFor();await page.locator('#content[aria-busy=false]').waitFor();};
    const search=async text=>{
      await Promise.all([
        page.waitForResponse(r=>r.url().includes('/api/admin/')&&new URL(r.url()).searchParams.get('search')===text&&r.status()===200),
        page.getByRole('searchbox').fill(text),
      ]);
      await page.locator('#content[aria-busy=false]').waitFor();
    };
    const save=async(label='Tạo mới')=>{await page.getByRole('button',{name:label,exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});await page.locator('#content[aria-busy=false]').waitFor();};
    const remove=async name=>{
      await page.getByRole('button',{name:'Xóa '+name,exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
      await page.locator('#dialog').waitFor({state:'hidden'});
      await page.locator('#content[aria-busy=false]').waitFor();
    };
    await page.goto(base+'/admin');
    await check('self-hosted login, no inline CSP errors',async()=>{
      await page.getByRole('heading',{name:'Đăng nhập quản trị'}).waitFor();
      await page.screenshot({path:path.join(output,'01-login.png'),fullPage:true});
      assert.deepEqual(errors,[]);
    });
    await check('USER credentials rejected by the ADMIN portal',async()=>{
      await login('USER');
      await page.getByText('Tài khoản không có quyền đăng nhập cổng này',{exact:true}).waitFor();
      assert.equal(await page.locator('.sidebar').count(),0);
    });
    await check('ADMIN login, dashboard reads real statistics, no persisted token',async()=>{
      await login('ADMIN');await page.locator('#content[aria-busy=false]').waitFor();
      assert.equal(await page.locator('.stat').count(),4);
      assert.deepEqual(await page.evaluate(()=>({local:{...localStorage},session:{...sessionStorage}})),{local:{},session:{}});
      await page.screenshot({path:path.join(output,'02-overview.png'),fullPage:true});
    });
    await check('category create, search, edit',async()=>{
      await nav('Nhóm nguyên liệu');await page.getByRole('button',{name:'Thêm nhóm nguyên liệu',exact:true}).click();
      await page.getByLabel('Tên nhóm nguyên liệu',{exact:true}).fill(prefix+'-category');await save();
      await search(prefix+'-category');
      await page.getByRole('button',{name:'Sửa '+prefix+'-category',exact:true}).click();
      await page.getByLabel('Tên nhóm nguyên liệu',{exact:true}).fill(prefix+'-category-edited');await save('Lưu thay đổi');
      category=(await pool.query('SELECT id FROM ingredient_categories WHERE name=$1',[prefix+'-category-edited'])).rows[0].id;
    });
    await check('ingredient create with category and decimal unit metadata',async()=>{
      await nav('Nguyên liệu');await page.getByRole('button',{name:'Thêm nguyên liệu',exact:true}).click();
      await page.getByLabel('Tên nguyên liệu',{exact:true}).fill(prefix+'-ingredient');
      await page.getByLabel('Nhóm nguyên liệu',{exact:true}).selectOption(String(category));
      await page.getByLabel('Đơn vị mặc định',{exact:true}).fill('kg');await save();
      await search(prefix+'-ingredient');
      await page.screenshot({path:path.join(output,'04-ingredients.png'),fullPage:true});
    });
    await check('region labels are escaped, not executable HTML',async()=>{
      await nav('Vùng miền');await page.getByRole('button',{name:'Thêm vùng miền',exact:true}).click();
      const name=prefix+' <img src=x onerror=alert(1)>';
      await page.getByLabel('Tên vùng miền',{exact:true}).fill(name);await save();await search(prefix);
      await page.getByText(name,{exact:true}).waitFor();
      assert.equal(await page.locator('img[src=x]').count(),0);
    });
    await check('recipe editor: create and preserve unknown source quantities',async()=>{
      await nav('Công thức');await page.getByRole('button',{name:'Thêm công thức',exact:true}).click();
      await page.getByLabel('Tên công thức',{exact:true}).fill(prefix+' công thức');
      await page.getByLabel('Vùng miền',{exact:true}).selectOption(String(region));
      await page.getByLabel('Loại món',{exact:true}).selectOption('SNACK');
      await page.getByLabel('Link hướng dẫn nguồn',{exact:true}).fill('https://example.com/recipe');
      await page.getByLabel('Nguyên liệu',{exact:true}).selectOption(String(ingredient));
      await page.getByLabel('Định lượng nguyên văn',{exact:true}).fill('Nêm theo khẩu vị');
      const image=await require('sharp')({create:{width:64,height:64,channels:3,background:'#75916e'}}).png().toBuffer();
      await page.getByLabel('Tải ảnh từ máy',{exact:true}).setInputFiles({name:'recipe.png',mimeType:'image/png',buffer:image});
      await page.getByText('Đã tải ảnh lên. Lưu công thức để áp dụng.',{exact:true}).waitFor();
      await page.screenshot({path:path.join(output,'05-recipe-editor.png'),fullPage:true});
      await save();await search(prefix);
      await page.getByRole('button',{name:'Sửa '+prefix+' công thức',exact:true}).click();
      assert.equal(await page.getByLabel('Lượng',{exact:true}).inputValue(),'');
      assert.equal(await page.getByLabel('Định lượng nguyên văn',{exact:true}).inputValue(),'Nêm theo khẩu vị');
      await page.getByLabel('Tên công thức',{exact:true}).fill(prefix+' công thức đã sửa');
      await page.getByLabel('Lượng',{exact:true}).fill('0.75');await save('Lưu thay đổi');
      const recipe=(await pool.query("SELECT ri.quantity::float8 AS quantity FROM recipe_ingredients ri JOIN recipes r ON r.id=ri.recipe_id WHERE r.name=$1",[prefix+' công thức đã sửa'])).rows[0];
      assert.equal(recipe.quantity,0.75);
      await page.screenshot({path:path.join(output,'03-recipes.png'),fullPage:true});
    });
    await check('empty search, real pagination and cuisine filter are usable',async()=>{
      await search(prefix+'-no-such-record');
      await page.getByText('Không tìm thấy kết quả',{exact:true}).waitFor();
      await search('');
      const next=page.getByRole('button',{name:'Sau',exact:true});
      if(await next.isEnabled()){
        await next.click();await page.getByText(/^Trang 2 \//).waitFor();
        await page.getByRole('button',{name:'Trước',exact:true}).click();await page.getByText(/^Trang 1 \//).waitFor();
      }
      await Promise.all([
        page.waitForResponse(r=>r.url().includes('cuisine=INTERNATIONAL')&&r.status()===200),
        page.getByRole('combobox',{name:'Tất cả nền ẩm thực',exact:true}).selectOption('INTERNATIONAL'),
      ]);
      await page.locator('#content[aria-busy=false]').waitFor();
      const labels=await page.locator('#list-body .badge').allTextContents();
      assert.ok(labels.every(label=>label==='Quốc tế'));
    });
    await check('network failure shows retry and never fake data',async()=>{
      await page.route('**/api/admin/regions?**',route=>route.abort());
      await page.getByRole('link',{name:'Vùng miền',exact:true}).first().click();
      await page.getByRole('alert').filter({hasText:'Không kết nối được máy chủ'}).waitFor();
      assert.equal(await page.locator('#list-body').count(),0);
      await page.unroute('**/api/admin/regions?**');
      await page.getByRole('button',{name:'Thử lại',exact:true}).click();
      await page.locator('#list-body').waitFor();
    });
    await check('delete referenced ingredient shows conflict and keeps dialog/data',async()=>{
      await nav('Nguyên liệu');await search(prefix+'-sample');
      await page.getByRole('button',{name:'Xóa '+prefix+'-sample',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
      await page.locator('.dialog-error .error-box').waitFor();
      assert.equal(await page.locator('#dialog').isVisible(),true);
      assert.match(await page.locator('.dialog-error').innerText(),/đang được sử dụng/);
      await page.getByRole('button',{name:'Hủy',exact:true}).click();
    });
    await check('cancel role promotion leaves the account unchanged',async()=>{
      await nav('Người dùng');await search(prefix);
      const row=page.locator('tr').filter({hasText:`${prefix}-USER@example.invalid`});
      await row.getByRole('button',{name:'Chuyển thành ADMIN',exact:true}).click();
      await page.getByRole('heading',{name:'Chuyển thành ADMIN?',exact:true}).waitFor();
      await page.getByRole('button',{name:'Hủy',exact:true}).click();
      assert.equal((await pool.query('SELECT role FROM users WHERE id=$1',[users[1]])).rows[0].role,'USER');
    });
    await check('confirm promotion/demotion, persisted roles and revoked sessions',async()=>{
      const row=page.locator('tr').filter({hasText:`${prefix}-USER@example.invalid`});
      await row.getByRole('button',{name:'Chuyển thành ADMIN',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});
      await row.getByRole('button',{name:'Chuyển thành USER',exact:true}).waitFor();
      assert.equal((await pool.query('SELECT role,token_version FROM users WHERE id=$1',[users[1]])).rows[0].role,'ADMIN');
      await page.screenshot({path:path.join(output,'08-role-promoted.png'),fullPage:true});
      await row.getByRole('button',{name:'Chuyển thành USER',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});
      await row.getByRole('button',{name:'Chuyển thành ADMIN',exact:true}).waitFor();
      const final=(await pool.query('SELECT role,token_version FROM users WHERE id=$1',[users[1]])).rows[0];
      assert.equal(final.role,'USER');assert.equal(final.token_version,2);
    });
    await check('lock/unlock only disposable user, self-lock button absent',async()=>{
      await nav('Người dùng');await search(prefix);
      const row=page.locator('tr').filter({hasText:`${prefix}-USER@example.invalid`});
      await row.getByRole('button',{name:'Khóa',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});
      await row.getByText('Bị khóa',{exact:true}).waitFor();
      assert.equal((await pool.query('SELECT status FROM users WHERE id=$1',[users[1]])).rows[0].status,'LOCKED');
      await row.getByRole('button',{name:'Mở khóa',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});
      await row.getByText('Hoạt động',{exact:true}).waitFor();
      const self=page.locator('tr').filter({hasText:`${prefix}-ADMIN@example.invalid`});
      assert.equal(await self.getByRole('button',{name:'Khóa',exact:true}).count(),0);
      await page.screenshot({path:path.join(output,'06-users.png'),fullPage:true});
    });
    await check('review moderation is persisted',async()=>{
      await nav('Đánh giá');await search(prefix);
      await page.getByRole('button',{name:'Ẩn đánh giá',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});
      await page.getByRole('button',{name:'Hiện lại',exact:true}).waitFor();
      assert.equal((await pool.query('SELECT visible FROM recipe_reviews WHERE user_id=$1',[users[1]])).rows[0].visible,false);
    });
    await check('AI usage view and date range validation',async()=>{
      await nav('Sử dụng AI');assert.equal(await page.locator('.stat').count(),4);
      await page.locator('#from').fill('2026-12-20');await page.locator('#to').fill('2026-12-01');
      await page.getByRole('button',{name:'Áp dụng',exact:true}).click();
      await page.getByRole('status').filter({hasText:'Ngày bắt đầu'}).waitFor();
    });
    await check('mobile navigation and table do not overflow viewport',async()=>{
      await page.setViewportSize({width:390,height:844});
      await page.getByRole('button',{name:'Mở menu',exact:true}).click();
      await nav('Công thức');await page.locator('#list-body tr').first().waitFor();
      await page.getByRole('status').filter({hasText:'Ngày bắt đầu'}).waitFor({state:'hidden'});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.screenshot({path:path.join(output,'07-mobile.png'),fullPage:true});
      await page.setViewportSize({width:1440,height:1050});
    });
    await check('delete created recipe and unreferenced category resources',async()=>{
      await search(prefix);await remove(prefix+' công thức đã sửa');
      await nav('Nguyên liệu');await search(prefix+'-ingredient');await remove(prefix+'-ingredient');
      await nav('Nhóm nguyên liệu');await search(prefix);await remove(prefix+'-category-edited');
      category=null;
    });
    await check('logout revokes refresh session and returns to login',async()=>{
      await page.getByRole('button',{name:'Đăng xuất',exact:true}).click();
      await page.getByRole('heading',{name:'Đăng nhập quản trị'}).waitFor();
      const sessions=await pool.query('SELECT revoked_at FROM refresh_tokens WHERE user_id=$1',[users[0]]);
      assert.ok(sessions.rows.length>0&&sessions.rows.every(r=>r.revoked_at));
      assert.deepEqual(errors,[]);
    });
    await check('self-demotion clears the browser session and returns to login',async()=>{
      await login('ADMIN');await page.locator('#content[aria-busy=false]').waitFor();
      await nav('Người dùng');await search(prefix);
      const other=page.locator('tr').filter({hasText:`${prefix}-USER@example.invalid`});
      await other.getByRole('button',{name:'Chuyển thành ADMIN',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();await page.locator('#dialog').waitFor({state:'hidden'});
      const self=page.locator('tr').filter({hasText:`${prefix}-ADMIN@example.invalid`});
      await self.getByRole('button',{name:'Chuyển thành USER',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
      await page.getByRole('heading',{name:'Đăng nhập quản trị'}).waitFor();
      assert.equal((await pool.query('SELECT role FROM users WHERE id=$1',[users[0]])).rows[0].role,'USER');
      assert.deepEqual(await page.evaluate(()=>({local:{...localStorage},session:{...sessionStorage}})),{local:{},session:{}});
    });
    await check('last-admin protection is shown without changing the account',async()=>{
      await login('USER');await page.locator('#content[aria-busy=false]').waitFor();
      await nav('Người dùng');await search(prefix);
      const self=page.locator('tr').filter({hasText:`${prefix}-USER@example.invalid`});
      await self.getByRole('button',{name:'Chuyển thành USER',exact:true}).click();
      await page.getByRole('button',{name:'Xác nhận',exact:true}).click();
      await page.locator('.dialog-error').getByText('Phải giữ ít nhất một quản trị viên đang hoạt động',{exact:true}).waitFor();
      assert.equal((await pool.query('SELECT role FROM users WHERE id=$1',[users[1]])).rows[0].role,'ADMIN');
      await page.screenshot({path:path.join(output,'09-last-admin-protection.png'),fullPage:true});
      await page.getByRole('button',{name:'Hủy',exact:true}).click();
      assert.deepEqual(errors,[]);
    });
    await fs.writeFile(path.join(output,'result.json'),JSON.stringify({passed:assertions,failed:0,backend:'real isolated PostgreSQL + HTTP',providerCalls:0,screenshots:9},null,2)+'\n');
    console.log(`Admin web: ${assertions} browser journeys passed; evidence in ${output}`);
  }finally{
    if(browser)await browser.close();
    if(server)await new Promise(r=>server.close(r));
    try{
      const assets=(await pool.query('SELECT filename FROM media_assets WHERE user_id=ANY($1::int[])',[users])).rows;
      await pool.query('DELETE FROM users WHERE id=ANY($1::int[])',[users]);
      await pool.query('DELETE FROM recipes WHERE slug LIKE $1',[prefix+'%']);
      await pool.query('DELETE FROM ingredients WHERE name LIKE $1',[prefix+'%']);
      await pool.query('DELETE FROM regions WHERE name LIKE $1',[prefix+'%']);
      await pool.query('DELETE FROM ingredient_categories WHERE name LIKE $1',[prefix+'%']);
      for(const asset of assets)await fs.unlink(path.join(require('../src/modules/media/mediaService').directory,asset.filename)).catch(()=>{});
    }finally{await pool.end();}
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
