import {esc, num, types, meals, groups, today, addDays, dayLabel, timestamp, safeUrl, createApi, intent, allPages} from './core.mjs';
import {chatStore} from './chat-store.mjs';
import {extras} from './extras.mjs';
import {ingredientRows,stockGroups,stockGroup,storageSuggestion} from './food-display.mjs';

const api=createApi(),root=document.querySelector('#app'),dialog=document.querySelector('#dialog');
const nav={home:['⌂','Trang chủ'],fridge:['▤','Tủ lạnh'],recipes:['♧','Món ngon'],plans:['▦','Thực đơn'],account:['○','Tài khoản']};
const moreNav={shopping:['☷','Đi chợ'],favorites:['♡','Yêu thích'],history:['◷','Lịch sử nấu'],reminders:['♧','Nhắc hạn'],families:['⌂','Gia đình'],waste:['↘','Hao hụt'],chat:['☘','Hỏi Bếp']};
let user=null,catalog=[],regions=[],categories=[],epoch=0,routeName='home',params=new URLSearchParams(),observer;
let planner=null,weekDay=today(),chat=null,messages=[],chatPending='',chatBusy=false,chatSaving=Promise.resolve(),chatError='';
let toastTimer,theme;
let recipeOrigin='recipes';
let recipeViews={recipes:{},favorites:{}};
try {theme=localStorage.getItem('bepnha-theme')||'system';}catch{theme='system';}
document.body.dataset.theme=theme;
const $=(selector,base=document)=>base.querySelector(selector);
const $$=(selector,base=document)=>[...base.querySelectorAll(selector)];
const get=async path=>{const stamp=epoch;const d=await api.request(path);if(stamp!==epoch)throw new DOMException('Màn hình đã thay đổi','AbortError');return d;};
const write=(path,body={},method='POST',headers={})=>api.request(path,{method,body:JSON.stringify(body),headers});
const button=(text,action,cls='secondary',data='')=>`<button type="button" class="${cls}" data-act="${action}" ${data}>${text}</button>`;
const empty=text=>`<div class="empty">${esc(text)}</div>`;
const field=(label,name,value='',type='text',attrs='')=>`<label>${esc(label)}<input name="${esc(name)}" type="${type}" value="${esc(value)}" ${attrs}></label>`;
const select=(label,name,values,value='')=>`<label>${esc(label)}<select name="${name}">${Object.entries(values).map(([id,label])=>`<option value="${esc(id)}" ${String(value)===String(id)?'selected':''}>${esc(label)}</option>`).join('')}</select></label>`;
const fd=form=>Object.fromEntries(new FormData(form));
const notify=text=>{clearTimeout(toastTimer);$('#toast').textContent=text;toastTimer=setTimeout(()=>$('#toast').textContent='',6500);};
const go=(page,query={})=>{if(page==='recipe'&&routeName!=='recipe')recipeOrigin=location.hash.slice(1)||'recipes';location.hash=page+(Object.keys(query).length?'?'+new URLSearchParams(query):'');};
const title=(name,subtitle='')=>{$('#page-title').textContent=name;$('#page-subtitle').textContent=subtitle;};
const content=()=>$('#content');
const run=async fn=>{try{return await fn();}catch(e){if(e.name!=='AbortError')notify(e.message||'Không thực hiện được. Thử lại nhé.');}};
function renderError(e) {content().innerHTML=`<div class="error" role="alert">${esc(e.message)}</div>${button('Thử tải lại','reload')}${e.status===401?button('Đăng nhập lại','logout'):''}`;}
function closeDialog(){dialog.close();dialog.replaceChildren();}
function openDialog(name,html,submit,wide=false) {
  if(dialog.open)dialog.close();
  dialog.className=wide?'wide':'';
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${esc(name)}</h2>${button('×','close','ghost icon','aria-label="Đóng"')}</div><div class="dialog-body">${submit?'<form>':''}${html}${submit?'<div class="error" role="alert" hidden></div><div class="actions"><button type="submit">Lưu</button></div></form>':''}</div>`;
  dialog.showModal();
  if(submit) {
    const form=$('form',dialog);
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(form.dataset.busy)return;
      const data=fd(form);form.dataset.busy='true';
      const inputs=$$('button,input,select,textarea',form);inputs.forEach(x=>x.disabled=true);
      $('.error',form).hidden=true;
      try {await submit(data,form);}
      catch(error){if(form.isConnected){$('.error',form).textContent=error.message;$('.error',form).hidden=false;}}
      finally{delete form.dataset.busy;inputs.forEach(x=>{if(x.isConnected)x.disabled=false;});}
    });
  }
  updateExpiry();
  return dialog;
}
function confirmAction(name,description,fn) {
  openDialog(name,`<p>${esc(description)}</p>`,async()=>{await fn();closeDialog();notify('Đã thực hiện');await route();});
}
const ingredientSelect=(selected='')=>`<label>Tìm nguyên liệu chuẩn<input type="search" data-catalog-search placeholder="Gõ để lọc danh mục"></label><label>Nguyên liệu<select name="ingredientId" required><option value="">Chọn nguyên liệu</option>${catalog.map(i=>`<option value="${i.id}" ${String(i.id)===String(selected)?'selected':''}>${esc(i.name)}</option>`).join('')}</select></label>`;
function expiry(initial=null,prefix='expiry') {
  const days=initial?Math.round((Date.parse(String(initial).slice(0,10))-Date.parse(today()))/86400000):1;
  return `<div class="expiry" data-prefix="${prefix}"><label class="check"><input type="checkbox" name="${prefix}None" ${initial?'':'checked'}> Không ghi hạn dùng</label><div class="stepper">${button('−','expiry-step','secondary','data-change="-1" aria-label="Giảm số ngày"')}<label class="grow">Số ngày còn lại<input name="${prefix}Days" type="number" min="${Math.min(0,days)}" max="3650" step="1" value="${days}"></label>${button('+','expiry-step','secondary','data-change="1" aria-label="Tăng số ngày"')}</div><p class="expiry-output"></p></div>`;
}
const expiryValue=(data,prefix='expiry')=>data[prefix+'None']?null:addDays(today(),Number(data[prefix+'Days']));
function updateExpiry() {
  $$('.expiry').forEach(box=>{
    const n=$('input[type=number]',box),none=$('input[type=checkbox]',box).checked;
    $('.expiry-output',box).textContent=none?'Không lưu ngày hết hạn':`${Number(n.value)<0?'Đã hết hạn '+Math.abs(Number(n.value))+' ngày':'Còn '+n.value+' ngày'} · ${dayLabel(addDays(today(),n.value))}`;
  });
}
function suggestExpiry(ingredient,box) {
  if(!box)return;
  const suggestion=storageSuggestion(ingredient),none=$('input[type=checkbox]',box),days=$('input[type=number]',box);
  none.checked=suggestion.days==null;days.value=suggestion.days??1;
  let note=$('.storage-note',box);
  if(!note){note=document.createElement('small');note.className='storage-note';box.append(note);}
  note.textContent='Gợi ý: '+suggestion.note;updateExpiry();
}
function stockLabel(i) {
  const expired=i.expiry_status==='EXPIRED';
  return `<span class="pill ${expired?'expired':i.expiry_status==='EXPIRING_SOON'?'warn':''}">${expired?'Đã hết hạn':i.expires_at?dayLabel(i.expires_at):'Không ghi hạn'}</span>`;
}
function recipeRow(r,extra='') {
  return `<div class="row"><button class="row-link grow" data-act="recipe" data-id="${r.id}"><h3>${esc(r.name)}</h3><p>${esc(types[r.dishType]||'Món ăn')} · ${r.matchPercentage==null?'':`Khớp ${r.matchPercentage}% · `}${r.canCook?'Đủ lượng trong tủ':'Xem lượng cần dùng'}</p></button>${extra}</div>`;
}
function shell() {
  const current=routeName==='recipe'?'recipes':routeName==='compose'?'plans':routeName;
  const links=items=>Object.entries(items).map(([key,[icon,label]])=>`<a class="nav-link" href="#${key}" ${current===key?'aria-current="page"':''}><b aria-hidden="true">${icon}</b>${label}</a>`).join('');
  root.innerHTML=`<aside class="rail"><a class="brand" href="#home"><img src="/app/assets/mark.svg" alt="">Bếp Nhà</a>${links(nav)}${links(moreNav)}<div class="rail-foot">Bữa cơm gọn hơn, ít lãng phí hơn.<br>Tài khoản dùng chung với Android.</div></aside><div class="workspace"><header class="top"><div><h1 id="page-title"></h1><small id="page-subtitle"></small></div><div class="top-actions">${button('⌕','search','ghost icon','aria-label="Tìm kiếm"')}${button('☷','shopping','ghost icon','aria-label="Danh sách mua sắm"')}${button('↻','reload','ghost icon','aria-label="Tải lại"')}</div></header><main id="main"><div id="search-box" hidden><input class="search" type="search" id="search" placeholder="Tìm trong danh sách" aria-label="Tìm trong danh sách"></div><section id="content" aria-live="polite"><p class="loading">Đang tải…</p></section></main></div><nav class="bottom" aria-label="Điều hướng chính">${Object.entries(nav).map(([key,[icon,label]])=>`<a href="#${key}" ${current===key?'aria-current="page"':''}><b aria-hidden="true">${icon}</b>${label}</a>`).join('')}</nav>${routeName==='chat'?'':`<button type="button" class="pet" data-act="chat"><img src="/app/assets/mark.svg" alt="">Hỏi Bếp</button>`}`;
  if(!['fridge','reminders','recipes','favorites','compose'].includes(routeName))$('[data-act=search]').hidden=true;
  const parents={recipe:recipeOrigin,shopping:'fridge',compose:'plans',favorites:'recipes',reminders:'fridge',history:'account',families:'account',waste:'account',sessions:'account',notifications:'account',chat:'home'};
  if(parents[routeName]){
    $('.top',root).insertAdjacentHTML('afterbegin',button('←','parent','ghost icon','aria-label="Quay lại"'));
    actions.parent=()=>{location.hash=parents[routeName];};
  }
}
function auth(mode='login',identifier='') {
  const captions={login:'Chào anh, vào Bếp nhé!',register:'Tạo tài khoản Bếp Nhà',forgot:'Lấy lại mật khẩu',reset:'Đặt mật khẩu mới'};
  const contact=identifier.includes('@')?'email':'phone';
  root.innerHTML=`<main id="main" class="auth"><a class="brand" href="#home"><img src="/app/assets/mark.svg" alt="">Bếp Nhà</a><div class="card"><h1>${captions[mode]}</h1><form id="auth-form">${mode==='register'?field('Tên hiển thị','fullName','','text','required maxlength="100"'):''}${field('Email hoặc số điện thoại','identifier',identifier,'text','required autocomplete="username" maxlength="255"')}${mode==='reset'?field('Mã OTP 6 số','otp','','text','required inputmode="numeric" pattern="[0-9]{6}"'):''}${mode!=='forgot'?field(mode==='reset'?'Mật khẩu mới':'Mật khẩu','password','','password',`required minlength="6" autocomplete="${mode==='login'?'current-password':'new-password'}"`):''}<div class="error" id="auth-error" role="alert" hidden></div><button class="full" type="submit">${{login:'Đăng nhập',register:'Đăng ký',forgot:'Gửi OTP',reset:'Đổi mật khẩu'}[mode]}</button></form><div class="auth-links">${button(mode==='login'?'Tạo tài khoản':'Đăng nhập','auth-mode','ghost',`data-mode="${mode==='login'?'register':'login'}"`)}${button(mode==='forgot'?'Đã có OTP':'Quên mật khẩu','auth-mode','ghost',`data-mode="${mode==='forgot'?'reset':'forgot'}"`)}</div></div><p class="muted">Dùng tài khoản USER như trên Android. Phiên đăng nhập chỉ nằm trong tab này; tải lại trang cần đăng nhập lại.</p><a href="https://admin-api.hminhtri.cloud/admin/" rel="noreferrer">Đến cổng quản trị</a></main>`;
  $('#auth-form').addEventListener('submit',e=>run(async()=>{
    e.preventDefault();const form=e.currentTarget,data=fd(form),submit=$('[type=submit]',form);
    if(submit.disabled)return;submit.disabled=true;$('#auth-error').hidden=true;
    try {
      const identity=data.identifier.trim(),body={[identity.includes('@')?'email':'phone']:identity};
      if(mode==='login'){user=await api.login(identity,data.password);await initialize();return;}
      if(mode==='register'){await write('/auth/register',{...body,password:data.password,fullName:data.fullName});notify('Đăng ký thành công. Anh đăng nhập nhé.');auth('login',identity);}
      if(mode==='forgot'){const d=await write('/auth/forgot-password',body);notify(d.message);auth('reset',identity);}
      if(mode==='reset'){await write('/auth/reset-password',{...body,otp:data.otp,newPassword:data.password});notify('Đã đổi mật khẩu');auth('login',identity);}
    }catch(error){if($('#auth-error')){$('#auth-error').hidden=false;$('#auth-error').textContent=error.message;}}
    finally{if(submit.isConnected)submit.disabled=false;}
  }));
}
async function initialize() {
  recipeViews={recipes:{},favorites:{}};recipeOrigin='recipes';
  chat=chatStore(user);messages=[];chatPending='';chatError='';
  try {messages=await chat.load();}catch(e){chatError=e.message;}
  [catalog,regions,categories]=await Promise.all([get('/ingredients').then(d=>d.ingredients),get('/regions').then(d=>d.regions),get('/ingredient-categories').then(d=>d.categories||d['ingredient-categories']||[])]);
  if(!location.hash||location.hash==='#')go('home');
  else await route();
}
async function route() {
  if(!user){auth();return;}
  observer?.disconnect();epoch++;
  const [name,query='']=location.hash.slice(1).split('?');routeName=name||'home';params=new URLSearchParams(query);
  shell();const start=epoch;
  const loaders={home,fridge:()=>fridge(false),reminders:()=>fridge(true),recipes:()=>recipes(false),favorites:()=>recipes(true),recipe:detail,shopping,plans,compose,chat:chatView,history,account,families:()=>extraView('families'),waste:()=>extraView('waste'),sessions:()=>extraView('sessions'),notifications:()=>extraView('notifications')};
  try {await (loaders[routeName]||account)(start);}catch(e){if(start===epoch)renderError(e);}
}
async function home(stamp) {
  title('Chào '+(user.fullName||user.full_name||'anh')+'!','Hôm nay ăn gì? Để Bếp giúp nhé.');
  const [summary,suggestions]=await Promise.all([get('/fridge/summary'),get('/recipes/recommendations?limit=5&regionIds=all')]);
  if(stamp!==epoch)return;
  content().innerHTML=`<div class="hero card"><div><h2>Bữa cơm nhẹ đầu hơn.</h2><p>Chọn bữa, Bếp xếp món và gom danh sách cần mua.</p>${button('Lên thực đơn','random','')}</div><img src="/app/assets/mark.svg" alt="Bếp"></div><div class="stats"><div class="stat"><strong>${summary.totalItems}</strong><small>Nguyên liệu trong tủ</small></div><div class="stat"><strong>${summary.expiringSoonItems}</strong><small>Sắp hết hạn</small></div><div class="stat"><strong>${summary.expiredItems}</strong><small>Đã hết hạn</small></div></div><div class="section-title"><h2>Từ tủ lạnh của anh</h2><a href="#recipes">Xem món</a></div>${(suggestions.recipes||[]).map(r=>recipeRow(r)).join('')||empty('Chưa có món phù hợp. Thử thêm nguyên liệu nhé.')}<div class="actions">${button('Chụp nguyên liệu','scan','','data-kind="ingredients"')}${button('Nhắc hạn','reminders')}${button('Đi chợ','shopping')}</div>`;
}
async function fridge(remind=false) {
  title(remind?'Nhắc hạn':'Tủ lạnh',remind?'Còn trong tủ, cần anh xem lại.':'Chạm một dòng để sửa hoặc ghi nhận đã dùng.');
  const data=await get('/fridge');if(!content())return;
  let group='',term='',sort='expiry',visibleRows=[];
  $('#page-title').insertAdjacentHTML('afterend',button('+','stock-menu','ghost icon title-add','aria-label="Thêm nguyên liệu"'));
  content().innerHTML=`<div class="chips" id="food-groups">${Object.entries({'':'Tất cả',...stockGroups}).map(([id,label])=>button(esc(label),'food-group','chip'+(!id?' active':''),`data-group="${id}"`)).join('')}</div><div class="filters"><label>Sắp xếp<select id="stock-sort"><option value="expiry">Hạn gần trước</option><option value="name">Tên A–Z</option><option value="new">Mới thêm</option></select></label></div><div id="stock-list"></div><div class="actions">${button('Dọn hết tủ lạnh','stock-clear','ghost')}</div>`;
  actions['stock-menu']=()=>openDialog('Thêm nguyên liệu',`<div class="grid-menu">${button('Chụp nguyên liệu','scan','','data-kind="ingredients"')}${button('Scan hóa đơn','scan','secondary','data-kind="receipt"')}${button('Thêm thủ công','stock-add')}</div>`);
  actions['stock-clear']=()=>{
    const selected=[...visibleRows],scope=group?stockGroups[group]:'Tất cả';
    if(!selected.length){notify('Không có nguyên liệu trong phạm vi đang xem.');return;}
    openDialog(group?'Dọn nhóm '+scope:'Dọn hết tủ lạnh',`<p>Xóa ${selected.length} lô đang hiển thị · Nhóm: ${esc(scope)}${term?' · Tìm: '+esc(term):''}${remind?' · Chỉ các lô trong danh sách nhắc hạn':''}. Nhóm khác và lô bị bộ lọc ẩn đi được giữ nguyên. Không xóa lịch nấu, thực đơn hay tủ gia đình. Lô mới được thêm sau khi anh mở trang này sẽ được giữ.</p>${field('Gõ XÓA để xác nhận','confirmation','','text','required')}`,async value=>{
    if(value.confirmation!=='XÓA')throw Error('Anh gõ XÓA để xác nhận.');
    await write('/fridge/clear',{items:selected.map(i=>({id:i.id,quantity:Number(i.quantity),unit:i.unit,expiresAt:i.expires_at}))});
    closeDialog();await route();notify('Đã dọn các lô đã xác nhận.');
    });
  };
  const render=()=>{
    let rows=data.ingredients.filter(i=>(!group||stockGroup(i)===group)&&(!remind||['EXPIRED','EXPIRING_SOON'].includes(i.expiry_status))&&i.name.toLocaleLowerCase('vi').includes(term));
    if(sort==='name')rows.sort((a,b)=>a.name.localeCompare(b.name,'vi'));if(sort==='new')rows.sort((a,b)=>b.id-a.id);
    visibleRows=rows;
    $('[data-act=stock-clear]').textContent=group?'Dọn nhóm '+stockGroups[group]:'Dọn hết tủ lạnh';
    $('[data-act=stock-clear]').disabled=!rows.length;
    $('#stock-list').innerHTML=rows.map(i=>`<div class="row"><button class="row-link grow" data-act="stock-edit" data-id="${i.id}"><h3>${esc(i.name)} · ${num(i.quantity)} ${esc(i.unit)}</h3><p>${esc(i.category_name||'')}${Number(i.reservedQuantity)>0?` · Đã dành ${num(i.reservedQuantity)}, tự do ${num(i.freeQuantity)}`:''}</p></button>${i.display_group==='FRUIT'?button('Không còn trong tủ','stock-used','ghost',`data-id="${i.id}"`):''}${stockLabel(i)}</div>`).join('')||empty(remind?'Không có nguyên liệu cần nhắc hạn.':'Tủ đang trống hoặc chưa có nguyên liệu trong nhóm này.');
  };
  actions['food-group']=el=>{group=el.dataset.group;$$('#food-groups button').forEach(b=>b.classList.toggle('active',b===el));render();};
  $('#stock-sort').onchange=e=>{sort=e.target.value;render();};
  $('#search').oninput=e=>{term=e.target.value.trim().toLocaleLowerCase('vi');render();};
  actions['stock-edit']=el=>stockForm(data.ingredients.find(i=>i.id===Number(el.dataset.id)));
  actions['stock-used']=el=>{
    const i=data.ingredients.find(i=>i.id===Number(el.dataset.id)),send=intent(`/fridge/${i.id}/adjustments`);
    openDialog('Không còn '+i.name+' trong tủ',`<p>Bỏ ${num(i.quantity)} ${esc(i.unit)} khỏi tồn kho. Chọn đúng lý do, không mặc định là đã ăn.</p>${select('Lý do','reason',{'':'Chọn lý do',USED:'Đã dùng',EXPIRED:'Hết hạn',SPOILED:'Bị hỏng',OTHER:'Bỏ khỏi tủ / lý do khác'})}`,async value=>{
      if(!value.reason)throw Error('Anh chọn lý do trước nhé.');
      await send(api,{quantity:Number(i.quantity),reason:value.reason});closeDialog();await route();notify('Đã cập nhật tồn kho.');
    });
  };
  render();
}
function stockForm(item=null,household=null) {
  const base=household?`/households/${household}/fridge`:'/fridge';
  const html=`${item?`<h3>${esc(item.name)}</h3>`:ingredientSelect()}<div class="split">${field('Số lượng','quantity',item?.quantity??'','number','required min="0.01" step="0.01"')}${field('Đơn vị','unit',item?.unit||'','text','required maxlength="30"')}</div>${expiry(item?.expires_at)}${item?`<div class="actions">${button('Ghi nhận đã dùng / bỏ đi','stock-adjust','secondary',`data-id="${item.id}" ${household?'hidden':''}`)}${button('Xóa lô','stock-delete','ghost',`data-id="${item.id}" data-household="${household||''}"`)}</div>`:''}`;
  openDialog(item?'Sửa nguyên liệu':'Thêm vào tủ',html,async data=>{
    const body={quantity:Number(data.quantity),unit:data.unit,expiresAt:expiryValue(data)};
    if(!item)body.ingredientId=Number(data.ingredientId);
    await write(base+(item?'/'+item.id:''),body,item?'PUT':'POST');closeDialog();notify('Đã lưu vào tủ');household?await extra.household(household):await route();
  });
  actions['stock-adjust']=()=>adjustForm(item);
}
function adjustForm(item) {
  const submit=intent(`/fridge/${item.id}/adjustments`);
  openDialog('Ghi nhận '+item.name,`${field('Lượng đã dùng / bỏ đi ('+item.unit+')','quantity','','number',`required min="0.01" max="${item.quantity}" step="0.01"`)}${select('Lý do','reason',{USED:'Đã dùng',EXPIRED:'Hết hạn',SPOILED:'Hỏng',OTHER:'Bỏ đi vì lý do khác'})}${field('Ghi chú (không bắt buộc)','note')}`,async data=>{
    await submit(api,{...data,quantity:Number(data.quantity)});closeDialog();notify('Đã ghi nhận và trừ đúng lượng');await route();
  });
}
async function recipes(favorites=false) {
  title(favorites?'Món yêu thích':'Món ngon','Chạm món để xem, nấu hoặc lên thực đơn.');
  const state=recipeViews[favorites?'favorites':'recipes'];
  let dishType=state.dishType||'',term=state.term||'',page=0,loading=false,hasMore=true,rows=[],path=favorites?'/favorites':'/recipes',loadStamp=0;
  content().innerHTML=`<div class="filters"><label class="check"><input type="checkbox" id="can-cook" ${state.canCook?'checked':''}> Chỉ món đủ lượng</label></div><div class="chips" id="dish-types">${Object.entries({'':'Tất cả',...types}).map(([id,label])=>`<label class="chip"><input type="checkbox" data-type="${id}" ${id===dishType?'checked':''}>${esc(label)}</label>`).join('')}</div><div id="recipe-list"></div><div class="loader" id="recipe-end"></div><div id="recipe-error"></div>`;
  $('#search').value=term;if(term)$('#search-box').hidden=false;
  const viewEpoch=epoch;
  async function load(reset=false) {
    if(reset){loadStamp++;page=0;rows=[];hasMore=true;loading=false;$('#recipe-list').replaceChildren();}
    if(loading||!hasMore||viewEpoch!==epoch)return;loading=true;const seq=loadStamp;
    $('#recipe-end').textContent='Đang tải…';$('#recipe-error').replaceChildren();
    try {
      const q=new URLSearchParams({page:page+1,limit:30,search:term,cuisine:'ALL',regionIds:'all',...(dishType?{dishType}:{}),...($('#can-cook').checked?{canCook:true}:{})});
      const d=await get(path+'?'+q);
      if(seq!==loadStamp||viewEpoch!==epoch)return;
      page++;rows.push(...d.recipes);hasMore=page<(d.pagination?.totalPages||1);
      $('#recipe-list').innerHTML=rows.map(r=>recipeRow(r)).join('')||empty('Chưa có món phù hợp bộ lọc này.');
    }catch(e){if(seq===loadStamp&&viewEpoch===epoch)$('#recipe-error').innerHTML=`<p class="error">${esc(e.message)}</p>${button('Thử lại','recipe-retry')}`;}
    finally{if(seq===loadStamp&&viewEpoch===epoch){loading=false;$('#recipe-end').textContent='';}}
  }
  actions['recipe-retry']=()=>load();
  $('#can-cook').onchange=()=>{state.canCook=$('#can-cook').checked;run(()=>load(true));};
  $('#dish-types').onchange=e=>{dishType=e.target.dataset.type||'';state.dishType=dishType;$$('[data-type]').forEach(x=>x.checked=x===e.target);run(()=>load(true));};
  let delay;$('#search').oninput=e=>{clearTimeout(delay);term=e.target.value.trim();state.term=term;delay=setTimeout(()=>run(()=>load(true)),300);};
  await load();observer=new IntersectionObserver(entries=>{if(entries[0].isIntersecting)run(()=>load());},{rootMargin:'250px'});observer.observe($('#recipe-end'));
}
async function detail(stamp) {
  title('Chi tiết món');const id=Number(params.get('id')),servings=Number(params.get('servings')||1);
  const [result,reviews,mine]=await Promise.all([get(`/recipes/${id}?servings=${servings}`),get(`/recipes/${id}/reviews?limit=30`),get(`/recipes/${id}/my-review`)]);
  if(stamp!==epoch)return;const r=result.recipe;
  title(r.name);
  const image=safeUrl(r.imageUrl),url=safeUrl(r.sourceUrl);
  content().innerHTML=`${image?`<img class="recipe-cover" src="${esc(image)}" alt="${esc(r.name)}">`:''}<div class="actions">${button('Ghi nhận đã nấu','cook','',`data-id="${id}"`)}${button(r.isFavorite?'Bỏ yêu thích':'♡ Yêu thích','favorite','secondary',`data-id="${id}" data-value="${!r.isFavorite}"`)}${button('Mua phần còn thiếu','missing','secondary',`data-id="${id}"`)}${button('Thêm vào thực đơn','add-plan','secondary',`data-id="${id}"`)}${button('Hẹn giờ','timer')}</div><div class="filters">${field('Phần ăn','servings',servings,'number','min="1" max="100" step="1"')}<small>1 phần là lượng trong công thức gốc, không mặc định là 1 người.</small></div><h2>Nguyên liệu</h2>${ingredientRows(r.ingredients,servings)}${r.quantityNotes?`<p class="notice">${esc(r.quantityNotes)}</p>`:''}${url?`<p><a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Mở hướng dẫn từ nguồn ↗</a></p>`:''}<h2>Đánh giá</h2>${button(mine.review?'Sửa đánh giá của anh':'Viết đánh giá','review','secondary',`data-id="${id}"`)}${(reviews.reviews||[]).map(i=>`<div class="row"><div><h3>${esc(i.userName||i.fullName||'Thành viên')} · ${num(i.rating)} / 5</h3><p>${esc(i.comment||'')}</p></div></div>`).join('')||empty('Chưa có đánh giá.')}`;
  $('[name=servings]').onchange=e=>{const n=Number(e.target.value);if(Number.isInteger(n)&&n>0)go('recipe',{id,servings:n});};
  actions.cook=()=>cookForm(r,servings,params.get('planId'));
  actions.review=()=>reviewForm(id,mine.review);
  actions.missing=()=>confirmAction('Thêm phần thiếu vào danh sách?',r.name,async()=>{const d=await write(`/shopping-list/from-recipe/${id}`,{servings});if(d.warnings?.length)notify(d.warnings.map(x=>x.message).join(' · '));});
  const avoided=r.ingredients.filter(i=>i.avoided);
  if(avoided.length)content().insertAdjacentHTML('afterbegin',`<p class="error">Có nguyên liệu trùng khẩu vị kiêng / dị ứng: ${esc(avoided.map(i=>i.name).join(', '))}. Anh kiểm tra kỹ, AI không bảo đảm an toàn dị ứng.</p>`);
}
async function cookForm(recipe,servings=1,planId=null) {
  const stock=(await get('/fridge')).ingredients.filter(i=>recipe.ingredients.some(x=>x.id===i.ingredient_id)&&i.expiry_status!=='EXPIRED');
  const send=intent('/cooking-sessions');
  openDialog('Ghi nhận đã nấu',`<h3>${esc(recipe.name)}</h3><p class="notice">Thiếu nguyên liệu vẫn ghi nhận được. Chỉ trừ lượng thật còn hạn trong tủ; không tự tạo lượng thiếu.</p>${select('Cách trừ kho','mode',{auto:'Tự động theo lượng rõ trong công thức',manual:'Chọn lượng thực tế đã dùng'})}<div id="manual-stock" hidden>${stock.map(i=>`<label>${esc(i.name)} · ${num(i.quantity)} ${esc(i.unit)}${field('Lượng dùng, để trống nếu không dùng','batch-'+i.id,'','number',`min="0" max="${i.quantity}" step="0.01"`)}</label>`).join('')||'<p>Không có lô phù hợp. Có thể ghi nhận mà không trừ kho.</p>'}</div>${field('Ghi chú','note')}`,async data=>{
    const body={recipeId:recipe.id,servings,allowMissing:true,note:data.note||null,...(planId?{planId:Number(planId)}:{})};
    if(data.mode==='manual')body.consumptions=stock.filter(i=>Number(data['batch-'+i.id])>0).map(i=>({fridgeItemId:i.id,quantity:Number(data['batch-'+i.id])}));
    await send(api,body);closeDialog();notify('Đã ghi nhận nấu, không trừ kho hai lần');go('history');
  });
  $('[name=mode]',dialog).onchange=e=>$('#manual-stock',dialog).hidden=e.target.value!=='manual';
  if(recipe.quantityNotes||recipe.ingredients.some(i=>i.quantity==null&&!i.assumedPantry)) {
    $('[name=mode]',dialog).value='manual';$('#manual-stock',dialog).hidden=false;
  }
}
function reviewForm(id,review) {
  openDialog('Đánh giá món',`${select('Số sao','rating',{5:'5 — Rất thích',4:'4 — Thích',3:'3 — Bình thường',2:'2 — Chưa thích',1:'1 — Không thích'},review?.rating||5)}<label>Nhận xét<textarea name="comment" maxlength="2000">${esc(review?.comment||'')}</textarea></label>${review?button('Xóa đánh giá','review-delete','ghost',`data-id="${id}"`):''}`,async data=>{await write(`/recipes/${id}/my-review`,{rating:Number(data.rating),comment:data.comment},'PUT');closeDialog();await route();});
}
async function shopping() {
  title('Đi chợ','Tick để nhớ đã lấy hàng. Chuyển vào tủ là bước riêng.');
  const rows=await allPages(api,'/shopping-list?status=OPEN','items');
  content().innerHTML=`<div class="actions">${button('Thêm món cần mua','shopping-add','')}${button('Đã mua đủ — thêm vào tủ','move-many')}${button('Chia sẻ','share-shopping')}</div><div id="shopping-list">${rows.map(i=>`<div class="row"><input type="checkbox" aria-label="Đã lấy ${esc(i.name)}" data-shopping="${i.id}" ${i.purchased?'checked':''}><button class="row-link grow" data-act="shopping-edit" data-id="${i.id}"><h3>${esc(i.name)}</h3><p>${num(i.quantity)} ${esc(i.unit)} · ${i.purchased?'Đã lấy':'Chưa lấy'}</p></button>${button('→ Tủ','move-one','ghost',`data-id="${i.id}"`)}</div>`).join('')||empty('Danh sách mua sắm đang trống.')}</div>`;
  $('#shopping-list').onchange=e=>run(async()=>{
    const input=e.target;if(!input.dataset.shopping)return;input.disabled=true;
    try{await write('/shopping-list/items/'+input.dataset.shopping,{purchased:input.checked},'PATCH');const item=rows.find(i=>i.id===Number(input.dataset.shopping));item.purchased=input.checked;$('p',input.closest('.row')).textContent=`${num(item.quantity)} ${item.unit} · ${item.purchased?'Đã lấy':'Chưa lấy'}`;}
    catch(e){input.checked=!input.checked;throw e;}finally{input.disabled=false;}
  });
  actions['shopping-edit']=el=>shoppingForm(rows.find(i=>i.id===Number(el.dataset.id)));
  actions['move-one']=el=>moveForm(rows.filter(i=>i.id===Number(el.dataset.id)));
  actions['move-many']=()=>moveForm(rows,true);
  if(rows.length)content().insertAdjacentHTML('beforeend',`<div class="actions">${button('Đã mua đủ — thêm tất cả vào tủ','move-many','')}</div>`);
  actions['share-shopping']=()=>shareText('Danh sách đi chợ',rows.map(i=>`${i.purchased?'☑':'☐'} ${i.name}: ${num(i.quantity)} ${i.unit}`).join('\n'));
}
function shoppingForm(item=null) {
  openDialog(item?'Sửa mục đi chợ':'Thêm món cần mua',`${item?`<h3>${esc(item.name)}</h3>`:ingredientSelect()}<div class="split">${field('Số lượng','quantity',item?.quantity??'','number','required min="0.01" step="0.01"')}${field('Đơn vị','unit',item?.unit||'','text','required maxlength="30"')}</div>${item?button('Xóa mục','shopping-delete','ghost',`data-id="${item.id}"`):''}`,async data=>{
    await write('/shopping-list/items'+(item?'/'+item.id:''),{quantity:Number(data.quantity),unit:data.unit,...(item?{}:{ingredientId:Number(data.ingredientId)})},item?'PATCH':'POST');
    closeDialog();notify('Đã lưu danh sách');await route();
  });
}
function moveForm(items,all=false) {
  if(!items.length){notify('Chưa có mục nào để chuyển');return;}
  openDialog('Kiểm tra hàng thực tế',`<p>${all?'Đã chọn tất cả. Bỏ chọn hàng chưa mua hoặc sửa lượng nếu mua khác danh sách.':'Chỉ chuyển các dòng anh chọn.'} Kiểm tra lượng và hạn trước khi lưu.</p>${items.map((i,k)=>`<div class="move-item"><label class="check"><input type="checkbox" name="pick${k}" ${all||i.purchased?'checked':''}>${esc(i.name)} (${esc(i.unit)})</label>${field('Lượng thực tế','qty'+k,i.quantity,'number','min="0.01" step="0.01"')}${expiry(null,'exp'+k)}</div>`).join('')}`,async data=>{
    const selected=items.flatMap((i,k)=>data['pick'+k]?[{id:i.id,quantity:Number(data['qty'+k]),expiresAt:expiryValue(data,'exp'+k)}]:[]);
    if(!selected.length)throw Error('Chọn ít nhất một mục anh đã mua.');
    await write('/shopping-list/move-to-fridge',{items:selected});closeDialog();notify('Đã chuyển hàng đã chọn vào tủ');await route();
  });
  items.forEach((i,k)=>suggestExpiry(catalog.find(c=>c.id===i.ingredientId)||i,$(`.expiry[data-prefix="exp${k}"]`,dialog)));
}
function monday(date){const n=new Date(date+'T12:00:00Z').getUTCDay();return addDays(date,-((n+6)%7));}
async function plans() {
  title('Thực đơn tuần','Chọn một ngày để xem các bữa.');
  const from=monday(weekDay),to=addDays(from,6),rows=await allPages(api,`/meal-plans?from=${from}&to=${to}`,'plans');
  content().innerHTML=`<div class="actions">${button('Soạn ngày','compose','')}${button('Để Bếp xếp món','random')}${button('Gom danh sách mua','plan-shopping')}</div><div class="week-nav">${button('←','week','ghost','data-change="-7" aria-label="Tuần trước"')}<strong>${dayLabel(from)} – ${dayLabel(to)}</strong>${button('→','week','ghost','data-change="7" aria-label="Tuần sau"')}</div><div class="week">${Array.from({length:7},(_,k)=>{const date=addDays(from,k);return `<button type="button" data-act="pick-day" data-date="${date}" class="${date===weekDay?'selected':''}" aria-label="Chọn ngày ${date}">${k===6?'CN':'T'+(k+2)}<strong>${Number(date.slice(-2))}${rows.some(p=>p.plannedDate===date)?' •':''}</strong></button>`;}).join('')}</div><h2>${dayLabel(weekDay)}</h2>${Object.entries(meals).map(([code,label])=>{const items=rows.filter(p=>p.plannedDate===weekDay&&p.meal===code);return items.length?`<h3>${label}</h3>${items.map(p=>`<div class="row"><button class="row-link grow" data-act="plan-open" data-id="${p.id}"><h3>${esc(p.recipeName)}</h3><p>${p.servings} phần${p.cookingSessionId?' · Đã nấu':''}</p></button>${button('×','plan-delete','ghost',`data-id="${p.id}" aria-label="Xóa ${esc(p.recipeName)} khỏi lịch"`)}</div>`).join('')}`:'';}).join('')||empty('Ngày này chưa có món. Anh soạn hoặc để Bếp xếp nhé.')}`;
  actions['plan-open']=el=>{const p=rows.find(p=>p.id===Number(el.dataset.id));if(p.recipeId)go('recipe',{id:p.recipeId,servings:p.servings,planId:p.id});else notify('Công thức đã bị xóa, lịch vẫn giữ tên món.');};
  actions['plan-shopping']=()=>confirmAction('Gom đồ cần mua?',`Từ ${dayLabel(from)} đến ${dayLabel(to)}, không tự đổi tồn kho.`,()=>write('/meal-plans/shopping-list',{from,to}));
}
async function compose() {
  title('Soạn ngày','Bộ lọc cuộn cùng danh sách, không che món.');
  if(planner?.dirty&&planner.date!==weekDay){notify('Anh còn bản soạn chưa lưu ngày '+dayLabel(planner.date)+'. Lưu hoặc bỏ bản đó trước nhé.');weekDay=planner.date;}
  if(!planner||planner.date!==weekDay){const d=await get('/meal-plans/day?date='+weekDay);planner={...d,dirty:false};}
  let meal='LUNCH',dishType='',page=0,term='',loading=false,more=true,seq=0,candidates=[];
  const viewEpoch=epoch;
  content().innerHTML=`<div class="filters">${field('Ngày soạn','planDate',planner.date,'date','required')}${select('Bữa ăn','meal',meals,meal)}</div><div class="selected-dishes" id="selected"></div><div class="chips" id="compose-types">${Object.entries({'':'Tất cả',...types}).map(([id,label])=>`<label class="chip"><input type="checkbox" data-type="${id}" ${!id?'checked':''}>${esc(label)}</label>`).join('')}</div><div class="actions">${button('Xem và lưu cả ngày','save-day','')}${button('Bỏ bản đang soạn','discard-draft')}</div><div id="compose-list"></div><div id="compose-end" class="loader"></div><div id="compose-error"></div>`;
  function selected(){$('#selected').innerHTML=planner.plans.map((p,k)=>button(`${esc(meals[p.meal])}: ${esc(p.recipeName||'Món #'+p.recipeId)} · ${p.servings} phần`,'selected-plan','chip',`data-index="${k}"`)).join('')||'<small>Chưa chọn món</small>';}
  async function load(reset=false) {
    if(reset){seq++;page=0;candidates=[];more=true;loading=false;}
    if(loading||!more||viewEpoch!==epoch)return;loading=true;const id=seq;
    $('#compose-end').textContent='Đang xếp theo nguyên liệu còn lại…';
    try{
      const d=await write('/meal-plans/preview',{date:planner.date,plans:planner.plans,meal,cuisine:'ALL',...(dishType?{dishType}:{}),search:term,page:page+1,limit:30});
      if(id!==seq||viewEpoch!==epoch)return;
      page++;more=page<(d.pagination?.totalPages||1);candidates.push(...d.recipes);
      $('#compose-list').innerHTML=candidates.map(r=>`<div class="row"><input type="checkbox" aria-label="Chọn ${esc(r.name)} cho ${meals[meal]}" data-pick="${r.id}" ${planner.plans.some(p=>p.recipeId===r.id&&p.meal===meal)?'checked':''}><div class="grow"><h3>${esc(r.name)}</h3><p>${esc(types[r.dishType]||'')} · Khớp ${r.matchPercentage}% · ${r.canCook?'Đủ lượng':'Có lượng cần kiểm tra'}</p></div></div>`).join('')||empty('Chưa có món phù hợp.');
      $('#compose-error').replaceChildren();
    }catch(e){if(id===seq&&viewEpoch===epoch)$('#compose-error').innerHTML=`<p class="error">${esc(e.message)}</p>${button('Thử tải lại','compose-retry')}`;}
    finally{if(id===seq&&viewEpoch===epoch){loading=false;$('#compose-end').textContent='';}}
  }
  selected();
  $('#compose-list').onchange=e=>run(async()=>{
    const id=Number(e.target.dataset.pick);if(!id)return;
    if(e.target.checked){const r=candidates.find(r=>r.id===id);planner.plans.push({recipeId:id,recipeName:r.name,meal,servings:1});}
    else planner.plans=planner.plans.filter(p=>!(p.recipeId===id&&p.meal===meal));
    planner.dirty=true;selected();await load(true);
  });
  $('[name=meal]').onchange=e=>{meal=e.target.value;run(()=>load(true));};
  $('[name=planDate]').onchange=e=>{if(planner.dirty){e.target.value=planner.date;notify('Lưu hoặc bỏ bản đang soạn trước khi đổi ngày.');return;}weekDay=e.target.value;planner=null;run(route);};
  $('#compose-types').onchange=e=>{dishType=e.target.dataset.type||'';$$('#compose-types input').forEach(x=>x.checked=x===e.target);run(()=>load(true));};
  let delay;$('#search').oninput=e=>{term=e.target.value.trim();clearTimeout(delay);delay=setTimeout(()=>run(()=>load(true)),300);};
  actions['compose-retry']=()=>load();
  actions['selected-plan']=el=>{
    const index=Number(el.dataset.index),p=planner.plans[index];
    openDialog(p.recipeName||'Món đã chọn',`${select('Bữa','meal',meals,p.meal)}${field('Phần ăn','servings',p.servings,'number','required min="1" max="100" step="1"')}${field('Ghi chú','note',p.note||'')}${button('Bỏ món này','draft-remove','ghost',`data-index="${index}"`)}`,async data=>{
      if(planner.plans.some((other,k)=>k!==index&&other.recipeId===p.recipeId&&other.meal===data.meal))throw Error('Món này đã được chọn trong bữa đó.');
      Object.assign(p,{meal:data.meal,servings:Number(data.servings),note:data.note||null});planner.dirty=true;closeDialog();selected();await load(true);
    });
  };
  actions['draft-remove']=el=>{planner.plans.splice(Number(el.dataset.index),1);planner.dirty=true;closeDialog();selected();run(()=>load(true));};
  actions['discard-draft']=()=>confirmAction('Bỏ bản đang soạn?','Chỉ bỏ thay đổi chưa lưu trên web; lịch trên server giữ nguyên.',async()=>{planner=null;});
  actions['save-day']=()=>openDialog('Xem cả ngày',`<p>${dayLabel(planner.date)} · ${planner.plans.length} món</p>${planner.plans.map(p=>`<div class="row"><div>${esc(meals[p.meal])}: ${esc(p.recipeName||'Món #'+p.recipeId)} · ${p.servings} phần</div></div>`).join('')||'<p>Lưu ngày rỗng sẽ xóa các món của ngày này.</p>'}<p class="notice">Nếu ngày đã thay đổi ở thiết bị khác, server sẽ từ chối ghi đè. Bản soạn trên web vẫn giữ để anh đối chiếu.</p>`,async()=>{
    await write('/meal-plans/day',{date:planner.date,revision:planner.revision,plans:planner.plans},'PUT');planner=null;closeDialog();notify('Đã lưu cả ngày');go('plans');
  },true);
  await load();observer=new IntersectionObserver(e=>{if(e[0].isIntersecting)run(()=>load());},{rootMargin:'250px'});observer.observe($('#compose-end'));
}
function randomForm() {
  const defaults={BREAKFAST:{SNACK:1},LUNCH:{SAVORY:1,SOUP:1,DESSERT:1},DINNER:{SAVORY:1,SOUP:1,DESSERT:1},SNACK:{SNACK:1}};
  openDialog('Để Bếp xếp món',`${field('Từ ngày','startDate',weekDay,'date','required')}${field('Số ngày','days',7,'number','required min="1" max="14" step="1"')}${select('Chọn từ','source',{ALL:'Tất cả món',FAVORITES:'Món yêu thích',COOKED:'Món đã nấu'})}${select('Cách xếp','mode',{ANY:'Chọn tự do, gom danh sách cần mua',FRIDGE:'Dựa trên lượng còn trong tủ'})}${field('Phần ăn','servings',1,'number','required min="1" max="100" step="1"')}<small>1 phần là lượng trong công thức gốc. Tối đa 12 món mỗi ngày.</small>${Object.entries(meals).map(([m,label])=>`<fieldset class="meal-courses"><legend><label class="check"><input type="checkbox" name="${m}" ${['LUNCH','DINNER'].includes(m)?'checked':''}>${label}</label></legend><div class="course-counts" data-course-meal="${m}" ${['LUNCH','DINNER'].includes(m)?'':'hidden'}>${Object.entries(types).map(([type,label])=>field(label,m+'_'+type,defaults[m][type]||0,'number','min="0" max="4" step="1" required')).join('')}</div></fieldset>`).join('')}`,async data=>{
    const selectedMeals=Object.keys(meals).filter(m=>data[m]);
    const config={startDate:data.startDate,days:Number(data.days),meals:selectedMeals,servings:Number(data.servings),mode:data.mode,cuisine:'ALL',regionIds:[],source:data.source,mealCourses:Object.fromEntries(selectedMeals.map(m=>[m,Object.fromEntries(Object.keys(types).map(t=>[t,Number(data[m+'_'+t])]))]))};
    const preview=await write('/meal-plans/generate',config);
    randomPreview(preview,config);
  });
  dialog.querySelectorAll('.meal-courses input[type=checkbox]').forEach(input=>input.onchange=()=>{$(`[data-course-meal="${input.name}"]`,dialog).hidden=!input.checked;});
  $('button[type=submit]',dialog).textContent='Xếp món để xem trước';
}
function randomPreview(preview,config) {
  const send=intent('/meal-plans/generate/confirm');let locked=false,rerolling=false;
  const render=()=>preview.days.map(d=>`<section class="preview-day" data-date="${d.date}"><div class="section-title"><h3>${dayLabel(d.date)}${d.retained?' · Giữ lịch cũ':''}</h3>${d.retained?'':button('↻','reroll-day','ghost icon',`data-date="${d.date}" aria-label="Đổi món ngày ${d.date}"`)}</div>${d.plans.map(p=>`<p>${esc(meals[p.meal])}: ${esc(p.recipeName||'Món #'+p.recipeId)}</p>`).join('')||'<p>Chưa tìm được món phù hợp.</p>'}${(preview.warnings||[]).filter(w=>w.date===d.date).map(w=>`<small class="error">${esc(w.message)}</small>`).join('')}</section>`).join('');
  openDialog('Thực đơn gợi ý',`<div id="random-days">${render()}</div><p class="notice">Chưa lưu. Bấm ↻ để đổi riêng ngày chưa lưu; các ngày khác giữ nguyên. Xác nhận mới lưu và gom đồ cần mua. Ngày đã có lịch không tự đổi.</p>`,async()=>{
    if(rerolling)throw Error('Chờ xếp lại ngày xong nhé.');
    locked=true;
    await send(api,{days:preview.days,mode:preview.mode});weekDay=config.startDate;closeDialog();notify('Đã lưu thực đơn và danh sách mua');go('shopping');
  },true);
  $('button[type=submit]',dialog).textContent='Xác nhận thực đơn';
  actions['reroll-day']=async el=>{
    if(locked){notify('Đã gửi xác nhận. Kiểm tra kết quả hoặc thử lại đúng thực đơn này trước khi đổi.');return;}
    if(rerolling)return;
    const index=preview.days.findIndex(d=>d.date===el.dataset.date),old=preview.days[index];if(!old||old.retained)return;
    rerolling=true;const form=$('form',dialog);form.dataset.busy='true';const buttons=$$('button',dialog);buttons.forEach(b=>b.disabled=true);
    try {
      const other=preview.days.filter(d=>d!==old&&!d.retained);
      const result=await write('/meal-plans/generate',{...config,startDate:old.date,days:1,excludeRecipeIds:old.plans.map(p=>p.recipeId),previewReservations:other.flatMap(d=>d.plans.map(p=>({date:d.date,recipeId:p.recipeId,servings:p.servings})))});
      if(result.days[0].retained)throw Error('Ngày này đã được lưu trên thiết bị khác. Đóng và tải lại lịch để kiểm tra.');
      preview.days[index]=result.days[0];preview.warnings=[...(preview.warnings||[]).filter(w=>w.date!==old.date),...(result.warnings||[])];
      $('#random-days',dialog).innerHTML=render();
    }finally{rerolling=false;delete form.dataset.busy;buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});}
  };
}
async function chatView() {
  title('Hỏi Bếp','Tư vấn từ tủ lạnh cá nhân; không tự ghi hay trừ kho.');
  content().innerHTML=`<div class="actions">${button('Xóa lịch sử','chat-clear','ghost')}</div><p class="notice">Lịch sử mã hóa trên trình duyệt này, tối đa 500 tin, riêng từng tài khoản. Chỉ 12 tin gần nhất gửi Gemini. Không đồng bộ lịch sử local từ Android.</p>${chatError?`<p class="error">${esc(chatError)}</p>`:''}<section class="chat" aria-label="Cuộc trò chuyện"><div class="chat-messages" id="messages"></div><form class="chat-compose" id="chat-form"><textarea name="message" aria-label="Tin nhắn cho Bếp" placeholder="Hỏi về món ăn, nguyên liệu, bảo quản…" maxlength="2000" required></textarea><button type="submit">Gửi</button></form><div class="error" id="chat-error" role="alert" hidden></div></section>`;
  const render=()=>{
    $('#messages').innerHTML=[...messages,...(chatPending?[{role:'user',content:chatPending}]:[])].map(m=>`<div class="bubble-line ${m.role==='user'?'user':'assistant'}"><div class="bubble"><strong>${m.role==='user'?'Anh':'Bếp'}</strong>${esc(m.content)}</div></div>`).join('')||empty('Hôm nay anh muốn nấu gì?');
    if(chatBusy)$('#messages').insertAdjacentHTML('beforeend','<p class="muted">Bếp đang trả lời…</p>');
    $('button[type=submit]',$('#chat-form')).disabled=chatBusy;
  };
  render();$('[name=message]').value=chatPending;
  $('#chat-form').onsubmit=e=>run(async()=>{
    e.preventDefault();if(chatBusy)return;
    const message=$('[name=message]').value.trim();if(!message)return;
    if(!confirmConsent())return;
    const owner=user.id;chatPending=message;chatBusy=true;$('#chat-error').hidden=true;render();
    try{
    const d=await write('/ai/chat',{message,history:messages.slice(-12).map(m=>({role:m.role,content:m.content.slice(0,2000)}))});
      if(!user||user.id!==owner)return;
      messages=[...messages,{role:'user',content:message},{role:'assistant',content:d.chat.reply}].slice(-500);chatPending='';
      try{await chat.save(messages);}catch(e){chatError=e.message;notify('Có trả lời nhưng chưa lưu được lịch sử: '+e.message);}
      if($('#chat-form'))$('[name=message]').value='';
    }catch(e){if($('#chat-error')){$('#chat-error').textContent=e.message+' Nội dung chưa mất; anh có thể gửi lại.';$('#chat-error').hidden=false;}}
    finally{chatBusy=false;if(routeName==='chat'&&user?.id===owner)render();}
  });
}
let aiConsentOwner=null;
function confirmConsent() {
  if(aiConsentOwner===user.id)return true;
  if(!window.confirm('Câu hỏi/lịch sử gần nhất và thông tin tủ lạnh/khẩu vị sẽ được gửi tới Gemini để tư vấn. Anh đồng ý gửi không?'))return false;
  aiConsentOwner=user.id;return true;
}
function scanForm(kind='ingredients') {
  openDialog(kind==='receipt'?'Scan hóa đơn':'Chụp nguyên liệu',`<p class="notice">Ảnh sẽ tải lên backend và gửi tới Gemini để nhận diện. Không tự thêm vào tủ. Anh sẽ chọn và kiểm tra từng dòng trước khi lưu.</p><label class="file-label">Chọn ảnh hoặc chụp ảnh<input type="file" name="image" accept="image/jpeg,image/png,image/webp" capture="environment" required></label><p class="muted">JPEG/PNG/WebP, tối đa 5 MB. Trình duyệt máy tính có thể mở chọn file thay camera.</p>`,async(_,form)=>{
    const file=form.elements.image.files[0];if(!file)throw Error('Chọn một ảnh trước nhé.');if(file.size>5*1024*1024)throw Error('Ảnh vượt 5 MB. Chọn ảnh nhỏ hơn nhé.');
    const body=new FormData();body.append('image',file);
    const d=await api.request(kind==='receipt'?'/ai/scan-receipt':'/ai/recognize-ingredients',{method:'POST',body});
    scanReview(d.recognition.items,kind);
  });
  $('button[type=submit]',dialog).textContent='Đồng ý gửi ảnh để nhận diện';
  $('.dialog-head',dialog).insertAdjacentHTML('afterbegin',button('←','close','ghost icon','aria-label="Quay lại"'));
}
function scanReview(items,kind='receipt') {
  const send=intent('/ai/import');
  openDialog('Kiểm tra trước khi thêm',`<p>Chỉ thêm những dòng anh tick. Xem lại lượng thực tế; ngày nhắc kiểm tra được gợi ý theo loại, chỉnh trong từng dòng. Đây không phải hạn đọc từ ảnh.</p><strong id="scan-count">Đã chọn 0/${items.length}</strong>${items.map((i,k)=>`<div class="scan-item"><label class="check"><input type="checkbox" name="pick${k}" data-scan-pick="${k}">${esc(i.detectedName)}</label><p class="muted">${esc(i.quantityNote||i.selectionTip||'Kiểm tra lại nguyên liệu và lượng thực tế.')}</p><details class="scan-details" ${!i.ingredientId?'open':''}><summary>Sửa thông tin dòng này</summary><label>Nguyên liệu chuẩn<select name="ingredient${k}"><option value="">Chọn nguyên liệu</option>${catalog.map(c=>`<option value="${c.id}" ${c.id===i.ingredientId?'selected':''}>${esc(c.name)}</option>`).join('')}</select></label><div class="split">${field('Lượng thực tế','quantity'+k,i.quantity??'','number','min="0.01" step="0.01"')}${field('Đơn vị','unit'+k,i.unit||i.defaultUnit||'')}</div>${expiry(null,'scanexp'+k)}</details></div>`).join('')}`,async data=>{
    const selected=items.flatMap((_,k)=>data['pick'+k]?[{ingredientId:Number(data['ingredient'+k]),quantity:Number(data['quantity'+k]),unit:data['unit'+k],expiresAt:expiryValue(data,'scanexp'+k)}]:[]);
    if(!selected.length)throw Error('Anh chọn ít nhất một dòng nhé.');
    if(selected.some(i=>!i.ingredientId||!Number.isFinite(i.quantity)||i.quantity<=0))throw Error('Các dòng đã chọn cần nguyên liệu chuẩn và lượng lớn hơn 0.');
    await send(api,{items:selected});closeDialog();notify(`Đã thêm đúng ${selected.length} nguyên liệu đã chọn`);go('fridge');
  },true);
  $('button[type=submit]',dialog).textContent='Thêm các dòng đã chọn vào tủ';
  // Only selected rows are validated; unfinished unselected drafts must not
  // prevent importing two reviewed rows out of five.
  $('form',dialog).noValidate=true;
  $('.dialog-head',dialog).insertAdjacentHTML('afterbegin',button('←','scan-back','ghost icon','aria-label="Quay lại"'));
  actions['scan-back']=()=>{if(window.confirm('Quay lại sẽ bỏ các dòng chưa thêm. Anh tiếp tục?'))scanForm(kind);};
  items.forEach((i,k)=>suggestExpiry(catalog.find(c=>c.id===i.ingredientId),$(`.expiry[data-prefix="scanexp${k}"]`,dialog)));
}
async function history() {
  title('Lịch sử nấu','Số lượng thực tế đã trừ ở từng lô.');
  const rows=await allPages(api,'/cooking-sessions','sessions');
  content().innerHTML=rows.map(s=>`<button class="row-link row" data-act="cooking-detail" data-id="${s.id}"><div><h3>${esc(s.recipeName)}</h3><p>${timestamp(s.createdAt)} · ${s.servings} phần</p></div></button>`).join('')||empty('Chưa có lần ghi nhận nấu.');
}
async function account() {
  title('Tài khoản','Cài đặt và những việc khác trong Bếp.');
  const profile=(await get('/settings/profile')).user;
  content().innerHTML=`<div class="card"><h2>${esc(profile.full_name||profile.email||profile.phone||'Thành viên')}</h2><p>${esc(profile.email||profile.phone||'')}</p><div class="actions">${button('Hồ sơ','profile')}${button('Khẩu vị & gia vị','preferences')}${button('Giao diện','theme')}</div></div><div class="grid-menu">${Object.entries(moreNav).filter(([key])=>key!=='chat').map(([key,[icon,label]])=>`<a href="#${key}">${icon} ${label}<span>${{shopping:'Đánh dấu hàng đã lấy',favorites:'Món anh đã lưu',history:'Những lần đã nấu',reminders:'Xem đồ sắp hết hạn',families:'Thành viên và tủ chung',waste:'Ghi nhận và thống kê theo đơn vị'}[key]}</span></a>`).join('')}<a href="#sessions">Phiên đăng nhập<span>Xem và thu hồi phiên</span></a><a href="#notifications">Cài đặt nhắc hạn<span>Dùng chung lịch nhắc với Android</span></a></div><h2>Bảo mật</h2><div class="actions">${button('Đổi mật khẩu','password')}${button('Đổi email / SĐT','contact')}${button('Xác minh liên hệ','verify')}${button('Đăng xuất mọi nơi','logout-all')}${button('Đăng xuất','logout')}${button('Xóa tài khoản','delete-account','ghost')}</div>`;
}
function timerForm() {
  openDialog('Hẹn giờ nấu',`${field('Số phút','minutes',5,'number','required min="1" max="1440" step="1"')}<p>Hẹn giờ chỉ hoạt động khi tab còn mở; trình duyệt có thể trì hoãn khi chạy nền.</p>`,async data=>{
    const end=Date.now()+Number(data.minutes)*60000;
    closeDialog();notify('Đã đặt hẹn giờ '+data.minutes+' phút');
    setTimeout(()=>notify('Hết giờ nấu! Anh kiểm tra món nhé.'),Math.max(0,end-Date.now()));
  });
}
async function shareText(title,text) {
  if(navigator.share){try{await navigator.share({title,text});return;}catch(e){if(e.name==='AbortError')return;}}
  openDialog(title,`<label>Sao chép để chia sẻ<textarea readonly rows="10">${esc(text)}</textarea></label>`);
}
const extra=extras({api,get,write,go,route,title,content,openDialog,closeDialog,confirmAction,notify,button,field,select,ingredientSelect,expiry,expiryValue,stockForm,stockLabel,empty,user:()=>user,updateUser:values=>Object.assign(user,values),catalog:()=>catalog,regions:()=>regions,shareText,setParent:fn=>{actions.parent=fn;}});
async function extraView(name){await extra[name]();}
const actions={
  close:()=>{if($('form[data-busy]',dialog)){notify('Đang gửi yêu cầu, chờ một chút nhé.');return;}closeDialog();},reload:()=>route(),shopping:()=>go('shopping'),chat:()=>go('chat'),reminders:()=>go('reminders'),compose:()=>go('compose'),
  search:()=>{const box=$('#search-box');box.hidden=!box.hidden;if(!box.hidden)$('#search').focus();},
  'auth-mode':el=>auth(el.dataset.mode,$('[name=identifier]')?.value||''),
  recipe:el=>go('recipe',{id:el.dataset.id}),'stock-add':()=>stockForm(),'shopping-add':()=>shoppingForm(),
  scan:el=>scanForm(el.dataset.kind),random:randomForm,timer:timerForm,
  'expiry-step':el=>{const input=$('input[type=number]',el.closest('.expiry'));input.value=Math.max(Number(input.min),Math.min(3650,Number(input.value)+Number(el.dataset.change)));$('input[type=checkbox]',el.closest('.expiry')).checked=false;updateExpiry();},
  'stock-delete':el=>{const id=el.dataset.id,h=el.dataset.household;confirmAction('Xóa lô này?','Xóa khỏi tủ, không phải ghi nhận hao hụt.',()=>write((h?`/households/${h}/fridge/`:'/fridge/')+id,{},'DELETE'));},
  'shopping-delete':el=>confirmAction('Xóa mục mua sắm?','Chỉ xóa mục đang chọn.',()=>write('/shopping-list/items/'+el.dataset.id,{},'DELETE')),
  favorite:async el=>{await write('/favorites/'+el.dataset.id,{},el.dataset.value==='true'?'POST':'DELETE');await route();},
  'review-delete':el=>confirmAction('Xóa đánh giá của anh?','Không ảnh hưởng đánh giá người khác.',()=>write(`/recipes/${el.dataset.id}/my-review`,{},'DELETE')),
  'add-plan':el=>openDialog('Thêm vào thực đơn',`${field('Ngày','plannedDate',weekDay,'date','required')}${select('Bữa','meal',meals,'LUNCH')}${field('Phần ăn','servings',1,'number','required min="1" max="100" step="1"')}`,async data=>{await write('/meal-plans',{...data,recipeId:Number(el.dataset.id),servings:Number(data.servings)});closeDialog();notify('Đã thêm vào thực đơn');}),
  'pick-day':el=>{weekDay=el.dataset.date;return route();},week:el=>{weekDay=addDays(weekDay,Number(el.dataset.change));return route();},
  'plan-delete':el=>confirmAction('Xóa món khỏi thực đơn?','Chỉ bỏ kế hoạch, không thay đổi kho.',()=>write('/meal-plans/'+el.dataset.id,{},'DELETE')),
  'cooking-detail':async el=>{const d=(await get('/cooking-sessions/'+el.dataset.id)).session;openDialog(d.recipeName,`<p>${timestamp(d.createdAt)} · ${d.servings} phần</p><p>${esc(d.note||'')}</p>${d.consumptions.map(i=>`<div class="row">${esc(i.ingredientName)}: ${num(i.quantity)} ${esc(i.unit)}</div>`).join('')||'<p>Không trừ lô nào trong tủ.</p>'}`);},
  'chat-clear':()=>{if(chatBusy){notify('Chờ Bếp trả lời xong trước khi xóa nhé.');return;}confirmAction('Xóa lịch sử trên trình duyệt này?','Không xóa dữ liệu Android hoặc tài khoản.',async()=>{await chat.clear();messages=[];chatPending='';});},
  logout:async()=>{if(chatBusy){notify('Chờ Bếp trả lời xong rồi đăng xuất nhé.');return;}if(planner?.dirty&&!window.confirm('Bản thực đơn chưa lưu sẽ mất khi đăng xuất. Anh vẫn muốn đăng xuất?'))return;await api.logout().catch(()=>{});user=null;messages=[];planner=null;aiConsentOwner=null;observer?.disconnect();closeDialog();auth();},
  theme:()=>openDialog('Giao diện',select('Chế độ','theme',{system:'Theo hệ thống',light:'Sáng',dark:'Tối'},theme),async data=>{theme=data.theme;document.body.dataset.theme=theme;try{localStorage.setItem('bepnha-theme',theme);}catch{}closeDialog();}),
  ...extra.actions,
};
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]');if(!el||el.disabled)return;
  if(el.tagName==='A')e.preventDefault();
  run(()=>(actions[el.dataset.act]||extra.actions[el.dataset.act])?.(el));
});
document.addEventListener('change',e=>{
  if(e.target.closest('.expiry'))updateExpiry();
  if(e.target.name==='ingredientId'){const form=e.target.closest('form'),c=catalog.find(i=>i.id===Number(e.target.value)),unit=$('[name=unit]',form);if(c&&unit)unit.value=c.default_unit||'';if(c)suggestExpiry(c,$('.expiry',form));}
  if(/^ingredient\d+$/.test(e.target.name)){const k=e.target.name.slice(10);suggestExpiry(catalog.find(c=>c.id===Number(e.target.value)),$(`.expiry[data-prefix="scanexp${k}"]`,dialog));}
  if(e.target.dataset.scanPick!==undefined){$('#scan-count').textContent=`Đã chọn ${$$('[data-scan-pick]:checked',dialog).length}/${$$('[data-scan-pick]',dialog).length}`;}
});
document.addEventListener('input',e=>{
  if(e.target.matches('[data-catalog-search]')){
    const select=$('[name=ingredientId]',e.target.closest('form')),term=e.target.value.trim().toLocaleLowerCase('vi');
    [...select.options].forEach(o=>o.hidden=!!o.value&&!o.textContent.toLocaleLowerCase('vi').includes(term));
  }
  if(e.target.closest('.expiry'))updateExpiry();
});
window.addEventListener('hashchange',()=>run(route));
window.addEventListener('beforeunload',e=>{if(planner?.dirty||chatBusy){e.preventDefault();e.returnValue='';}});
dialog.addEventListener('cancel',e=>{if($('form[data-busy]',dialog)){e.preventDefault();notify('Đang gửi yêu cầu, chờ một chút nhé.');}});
auth();
