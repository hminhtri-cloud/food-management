import {escape as e, number as n, date, safeUrl, slug, dishTypes, createApi} from './core.mjs';

const api = createApi();
const app = document.querySelector('#app'), dialog = document.querySelector('#dialog');
const icons = {
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  book:'M4 3h12a3 3 0 0 1 3 3v15H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3 M6 17h13 M8 7h7 M8 10h5',
  leaf:'M20 4C9 2 3 7 5 15s14 6 15-11Z M5 20 15 10',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10H3Z',
  pin:'M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 0 1 16 0Z M12 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6',
  users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2 M9 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8 M22 21v-2a4 4 0 0 0-3-4 M16 3a4 4 0 0 1 0 8',
  chat:'M21 11a9 9 0 0 1-9 9H3l2-5a9 9 0 1 1 16-4 M8 10h8 M8 14h5',
  chart:'M4 3v17h17 M8 15v-4 M13 15V7 M18 15v-6',
  arrow:'M5 12h14 M13 6l6 6-6 6', plus:'M12 5v14 M5 12h14',
  search:'M21 21l-5-5 M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14',
  edit:'m15 4 5 5 M4 20l4-1L21 6l-3-3L5 16Z',
  trash:'M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  close:'M6 6l12 12 M6 18 18 6', chevron:'m9 6 6 6-6 6',
  logout:'M9 4H4v16h5 M14 8l4 4-4 4 M8 12h13',
  refresh:'M20 7v5h-5 M4 17v-5h5 M6 6a8 8 0 0 1 13 3 M18 18a8 8 0 0 1-13-3',
  menu:'M4 6h16 M4 12h16 M4 18h16', settings:'M4 7h16 M4 17h16 M9 4v6 M15 14v6',
  shield:'M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z M8 12l3 3 5-6',
};
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name] || icons.grid}"/></svg>`;
const sections = {
  overview:{title:'Tổng quan', description:'Theo dõi hoạt động và quản lý nội dung Bếp Nhà.',icon:'grid'},
  recipes:{title:'Công thức',description:'Biên tập công thức, định lượng và nguồn hướng dẫn.',icon:'book',singular:'công thức',key:'recipe'},
  ingredients:{title:'Nguyên liệu',description:'Danh mục nguyên liệu chuẩn dùng chung trên ứng dụng.',icon:'leaf',singular:'nguyên liệu',key:'ingredient'},
  'ingredient-categories':{title:'Nhóm nguyên liệu',description:'Sắp xếp nguyên liệu thành các nhóm dễ quản lý.',icon:'folder',singular:'nhóm nguyên liệu',key:'category'},
  regions:{title:'Vùng miền',description:'Quản lý nguồn gốc vùng miền của các công thức.',icon:'pin',singular:'vùng miền',key:'region'},
  users:{title:'Người dùng',description:'Tra cứu tài khoản và kiểm soát quyền truy cập.',icon:'users'},
  reviews:{title:'Đánh giá',description:'Kiểm duyệt nội dung đánh giá từ người dùng.',icon:'chat'},
  ai:{title:'Sử dụng AI',description:'Theo dõi lượt gọi, lỗi và token do provider báo cáo.',icon:'chart'},
  account:{title:'Tài khoản quản trị',description:'Thông tin phiên và bảo mật tài khoản.',icon:'shield'},
};
let user = null, page = 'overview', pageIndex = 1, epoch = 0, search = '', filters = {}, currentRows = [], total = 0;
let from = new Date(Date.now()-29*86400000).toISOString().slice(0,10), to = new Date().toISOString().slice(0,10);
let toastTimer, searchTimer, activeController, focusBeforeDialog, dialogEpoch=0;
const PAGE_SIZE = 15;
const selected = (a,b) => String(a) === String(b) ? ' selected' : '';
const option = (value,label,chosen) => `<option value="${e(value)}"${selected(value,chosen)}>${e(label)}</option>`;
const badge = (text,type='neutral') => `<span class="badge ${type}">${e(text)}</span>`;
const empty = (title='Chưa có dữ liệu',description='Dữ liệu sẽ xuất hiện khi có hoạt động thực tế.') => `<div class="empty">${icon('folder')}<strong>${e(title)}</strong>${e(description)}</div>`;
const button = (text,action,ico='',style='') => `<button type="button" class="button ${style}" data-action="${action}">${ico?icon(ico):''}${e(text)}</button>`;
const field = (label,name,value='',type='text',extra='') => `<label class="field"><span>${e(label)}</span><input name="${name}" type="${type}" value="${e(value)}" ${extra}></label>`;
const selectField = (label,name,options) => `<label class="field"><span>${e(label)}</span><select name="${name}" aria-label="${e(label)}">${options}</select></label>`;
function toast(text) { const el=document.querySelector('#toast');clearTimeout(toastTimer);el.textContent=text;el.hidden=false;toastTimer=setTimeout(()=>{el.hidden=true;},5500); }
function showError(error) {
  if (error.status === 401) { api.clear();user=null;dialog.close();renderLogin('Phiên đã hết hạn. Vui lòng đăng nhập lại.'); return; }
  const el = document.querySelector('#content');
  if (el) el.innerHTML=`<div class="error-box" role="alert"><span>${e(error.message)}</span>${button('Thử lại','reload','refresh')}</div>`;
}
function brand() {return `<div class="brand"><img src="/admin/assets/mark.svg" alt=""><div><strong>Bếp Nhà</strong><small>Administration</small></div></div>`;}
function renderLogin(message='') {
  epoch++; activeController?.abort();clearTimeout(searchTimer);
  document.title='Đăng nhập — Bếp Nhà';
  app.innerHTML=`<main id="main" class="login-page">
    <aside class="login-aside">${brand()}<div class="login-copy"><div class="eyebrow">Không gian quản trị</div><h1>Chăm chút nội dung.<br>Vận hành gọn gàng.</h1><p>Một nơi để quản lý công thức, nguyên liệu và trải nghiệm của người dùng Bếp Nhà.</p></div><div class="login-footer">Bếp Nhà · Hệ thống quản lý thực phẩm</div></aside>
    <div class="login-form-wrap"><form id="login-form" class="login-form">
      <div class="login-mobile-brand">${brand()}</div><div class="eyebrow">Dành cho quản trị viên</div><h2>Đăng nhập quản trị</h2><p>Sử dụng tài khoản Admin đã được cấp để tiếp tục.</p>
      <div id="login-error" role="alert">${message?`<div class="error-box">${e(message)}</div>`:''}</div>
      ${field('Email hoặc số điện thoại','identifier','','text','required autocomplete="username" maxlength="254" placeholder="admin@example.com"')}
      <label class="field"><span>Mật khẩu</span><div class="password-wrap"><input name="password" aria-label="Mật khẩu" type="password" required autocomplete="current-password" maxlength="72" placeholder="Nhập mật khẩu"><button type="button" data-action="toggle-password" aria-label="Hiện mật khẩu">Hiện</button></div></label>
      <button class="button primary" type="submit">Đăng nhập ${icon('arrow')}</button>
      <div class="login-note">${icon('shield')} Chỉ tài khoản có quyền quản trị được truy cập.<br>Phiên chỉ giữ trong bộ nhớ của tab; tải lại trang sẽ cần đăng nhập lại.</div>
    </form></div></main>`;
  document.querySelector('#login-form').addEventListener('submit', async event => {
    event.preventDefault();const form=event.currentTarget, submit=form.querySelector('[type=submit]'), data=new FormData(form);
    submit.disabled=true;submit.textContent='Đang xác thực…';document.querySelector('#login-error').replaceChildren();
    try {user=await api.login(data.get('identifier').trim(),data.get('password'));form.reset();navigateFromHash();}
    catch(error){document.querySelector('#login-error').innerHTML=`<div class="error-box">${e(error.message)}</div>`;submit.disabled=false;submit.innerHTML=`Đăng nhập ${icon('arrow')}`;}
  });
}
function shell() {
  const nav=(keys)=>keys.map(key=>`<a href="#${key}" class="nav-link ${page===key?'active':''}" ${page===key?'aria-current="page"':''}>${icon(sections[key].icon)}${sections[key].title}</a>`).join('');
  const name=user.fullName||user.email||'Quản trị viên';
  app.innerHTML=`<button class="mobile-scrim" data-action="close-menu" aria-label="Đóng menu"></button><aside class="sidebar" aria-label="Điều hướng quản trị">${brand()}${nav(['overview'])}<div class="nav-label">Quản lý nội dung</div><nav>${nav(['recipes','ingredients','ingredient-categories','regions'])}<div class="nav-label">Vận hành</div>${nav(['users','reviews','ai'])}</nav>
    <div class="sidebar-bottom"><div class="profile"><a href="#account" class="avatar" aria-label="Tài khoản">${e(name.slice(0,2).toUpperCase())}</a><a href="#account"><div class="profile-name">${e(name)}</div><small>Quản trị viên</small></a><button class="logout" data-action="logout" aria-label="Đăng xuất" title="Đăng xuất">${icon('logout')}</button></div></div></aside>
    <div class="workspace"><header class="topbar"><button class="menu-toggle" data-action="menu" aria-label="Mở menu" aria-expanded="false">${icon('menu')}</button><div class="breadcrumb"><span>Không gian quản trị</span>${icon('chevron')}<span>${sections[page].title}</span></div><div class="top-meta"><span class="environment">API cùng máy chủ</span><time>${e(new Intl.DateTimeFormat('vi-VN',{dateStyle:'long'}).format(new Date()))}</time></div></header>
    <main id="main" class="main"><div class="page-heading"><div><div class="eyebrow">Bếp Nhà / Quản trị</div><h1 tabindex="-1">${sections[page].title}</h1><p>${sections[page].description}</p></div><div id="page-actions" class="actions"></div></div>
    <div id="content" aria-live="polite"></div><footer class="footer"><span>Bếp Nhà · Trang quản trị</span><span>Dữ liệu trực tiếp từ hệ thống · Không gian dành cho Admin</span></footer></main></div>`;
}
function periodForm() {return `<form id="period" class="period"><label for="from">Từ</label><input id="from" name="from" type="date" required value="${from}"><label for="to">Đến</label><input id="to" name="to" type="date" required value="${to}"><button class="button" type="submit">Áp dụng</button></form>`;}
async function navigateFromHash() {
  if(!user)return;
  page=Object.hasOwn(sections,location.hash.slice(1))?location.hash.slice(1):'overview';
  pageIndex=1;search='';filters={};shell();document.querySelector('h1').focus({preventScroll:true});
  if(['overview','ai'].includes(page)) {
    document.querySelector('#page-actions').innerHTML=periodForm();
    document.querySelector('#period').addEventListener('submit',event=>{
      event.preventDefault();const values=new FormData(event.currentTarget);
      if(values.get('from')>values.get('to')){toast('Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.');return;}
      from=values.get('from');to=values.get('to');load();
    });
  } else if(sections[page].singular) document.querySelector('#page-actions').innerHTML=button(`Thêm ${sections[page].singular}`,'create','plus','primary');
  await load();
}
async function load() {
  activeController?.abort();activeController=new AbortController();const requestEpoch=++epoch;
  const content=document.querySelector('#content');content.setAttribute('aria-busy','true');
  if(!document.querySelector('#list-body'))content.innerHTML='<div class="loading">Đang tải dữ liệu…</div>';
  try {
    const params = new URLSearchParams({from,to});
    const opts={signal:activeController.signal};
    if(page==='overview'){
      const [overview,recipes]=await Promise.all([api.request(`/admin/statistics/overview?${params}`,opts),api.request(`/admin/statistics/recipes?${params}&limit=5`,opts)]);
      if(requestEpoch!==epoch)return;
      content.innerHTML=overviewView(overview,recipes);
    }else if(page==='ai'){
      const data=await api.request(`/admin/statistics/ai?${params}`,opts);if(requestEpoch!==epoch)return;content.innerHTML=aiView(data);
    }else if(page==='account'){
      const data=await api.request('/auth/me',opts);if(requestEpoch!==epoch)return;
      content.innerHTML=`<div class="grid-two"><section class="panel"><div class="panel-head"><h2>Thông tin tài khoản</h2>${badge('Admin','good')}</div><div class="panel-body">${info('Họ và tên',data.user?.fullName||user.fullName)}${info('Email',data.user?.email||user.email)}${info('Điện thoại',data.user?.phone)}${info('Mã tài khoản',user.id)}<div class="spaced">${button('Đổi mật khẩu','password','shield')}</div></div></section><section class="panel"><div class="panel-head"><h2>Bảo mật phiên</h2></div><div class="panel-body"><p class="notice">Token chỉ được giữ trong bộ nhớ của tab, không ghi vào localStorage. Tải lại hoặc đóng trang sẽ cần đăng nhập lại. Dùng nút Đăng xuất để thu hồi phiên trên máy chủ.</p><div class="spaced">${button('Đăng xuất','logout','logout')}</div></div></section></div>`;
    }else{
      const query=new URLSearchParams({page:pageIndex,limit:PAGE_SIZE,search,...filters});
      const result=await api.request(`/admin/${page}?${query}`,opts);if(requestEpoch!==epoch)return;
      currentRows=result[page]||[];total=result.pagination?.total||0;
      if(pageIndex>1&&!currentRows.length){pageIndex--;await load();return;}
      if(document.querySelector('#list-body')){
        document.querySelector('#list-body').innerHTML=rowsView();
        document.querySelector('#list-pagination').innerHTML=paginationView();
      }else content.innerHTML=listView();
      wireFilters();
    }
  }catch(error){if(error.name!=='AbortError'&&requestEpoch===epoch)showError(error);}
  finally{if(requestEpoch===epoch)content.setAttribute('aria-busy','false');}
}
const info=(label,value)=>`<div class="system-row"><span>${e(label)}</span><strong>${e(value??'—')}</strong></div>`;
const stat=(label,value,note,ico)=>`<article class="stat"><div class="stat-top">${e(label)}${icon(ico)}</div><div class="stat-value">${n(value)}</div><div class="stat-note">${note}</div></article>`;
function rankList(rows,key) {
  return rows.length?`<ol class="ranking">${rows.map((r,i)=>`<li><span class="rank">${String(i+1).padStart(2,'0')}</span><a href="#recipes" class="rank-name">${e(r.name)}</a><span class="rank-count">${n(r[key])}</span></li>`).join('')}</ol>`:empty('Chưa có lượt xem','Không có sự kiện trong khoảng ngày đã chọn.');
}
function activityChart(rows) {
  if(!rows.length)return empty('Chưa có hoạt động','Không có lượt xem công thức trong khoảng ngày này.');
  const recent=rows.slice(-14),max=Math.max(...recent.map(r=>Number(r.views)),1);
  return `<div class="chart" role="img" aria-label="Lượt xem theo ngày có hoạt động">${recent.map(r=>`<div class="chart-column" title="${e(r.date)}: ${n(r.views)} lượt xem"><progress max="${max}" value="${Number(r.views)||0}" aria-label="${e(r.date)}: ${n(r.views)} lượt xem"></progress><small>${e(r.date.slice(5).split('-').reverse().join('/'))}</small></div>`).join('')}</div>`;
}
function overviewView({statistics:s,period},recipes) {
  return `<div class="stats">${stat('Người dùng',s.totalUsers,`<strong>${n(s.newUsers)}</strong> mới trong kỳ`,'users')}${stat('Công thức',s.totalRecipes,`<strong>${n(s.newRecipes)}</strong> mới trong kỳ`,'book')}${stat('Nguyên liệu chuẩn',s.totalIngredients,`${n(s.totalRegions)} vùng miền trong danh mục`,'leaf')}${stat('Lượt gọi AI trong kỳ',s.aiCalls,'Bao gồm cả yêu cầu thành công và lỗi','chart')}</div>
    <div class="grid-two"><div><section class="panel"><div class="panel-head"><div><h2>Hoạt động công thức</h2><p>${e(period.from)} — ${e(period.to)} · UTC</p></div>${badge(`${n(recipes.totals.views)} lượt xem`)}</div><div class="panel-body">${activityChart(recipes.daily)}<div class="chart-caption"><span class="legend">Lượt xem · tối đa 14 ngày có hoạt động gần nhất</span><span>${n(recipes.totals.recommendations)} lượt gợi ý</span></div></div></section>
    <section class="panel"><div class="panel-head"><div><h2>Quản lý nội dung</h2><p>Danh mục dùng chung giữa ứng dụng và hệ thống quản trị.</p></div></div><div class="panel-body"><div class="metric-grid"><a href="#recipes">${info('Kho công thức',n(s.totalRecipes))}${button('Biên tập công thức','go-recipes','arrow','ghost small')}</a><a href="#ingredients">${info('Nguyên liệu chuẩn',n(s.totalIngredients))}${button('Quản lý danh mục','go-ingredients','arrow','ghost small')}</a></div></div></section></div>
    <div><section class="panel"><div class="panel-head"><h2>Công thức được xem nhiều</h2><a class="panel-link" href="#recipes">Tất cả ${icon('arrow')}</a></div><div class="panel-body">${rankList(recipes.topViewed,'views')}</div></section>
    <section class="panel"><div class="panel-head"><h2>Tài khoản & nội dung</h2>${icon('shield')}</div><div class="panel-body">${info('Đang hoạt động',n(s.activeUsers))}${info('Tài khoản bị khóa',n(s.lockedUsers))}${info('Đã xóa',n(s.deletedUsers))}${info('Quản trị viên',n(s.adminUsers))}${info('Lượt yêu thích hiện tại',n(s.totalFavorites))}</div></section></div></div>`;
}
function aiView(data) {
  const t=data.totals;
  return `<div class="stats">${stat('Tổng yêu cầu',t.calls,'Theo khoảng ngày đã chọn · UTC','chart')}${stat('Thành công',t.successCalls,`${n(t.errorCalls)} yêu cầu báo lỗi`,'shield')}${stat('Input tokens',t.inputTokens,'Token đầu vào do provider báo cáo','arrow')}${stat('Output tokens',t.outputTokens,`${n(t.uniqueUsers)} người dùng trong kỳ`,'chat')}</div>
  <section class="panel"><div class="panel-head"><div><h2>Chi tiết theo mô hình</h2><p>${e(data.period.from)} — ${e(data.period.to)} · UTC</p></div></div>${data.byModel.length?`<div class="table-wrap"><table><thead><tr><th>PROVIDER / MODEL</th><th>TÁC VỤ</th><th>YÊU CẦU</th><th>THÀNH CÔNG</th><th>LỖI</th><th>INPUT</th><th>OUTPUT</th></tr></thead><tbody>${data.byModel.map(r=>`<tr><td><strong>${e(r.model)}</strong><div class="subline">${e(r.provider)}</div></td><td>${e(r.operation)}</td><td>${n(r.calls)}</td><td>${n(r.successCalls)}</td><td>${n(r.errorCalls)}</td><td>${n(r.inputTokens)}</td><td>${n(r.outputTokens)}</td></tr>`).join('')}</tbody></table></div>`:empty()}</section><p class="notice">Đây là thống kê sử dụng, không phải hóa đơn thanh toán. Hệ thống không tự ước tính chi phí khi chưa có đơn giá tương ứng.</p>`;
}
function filterSelect(name,label,values) {return `<select data-filter="${name}" aria-label="${label}">${option('',label,filters[name]||'')}${Object.entries(values).map(([key,value])=>option(key,value,filters[name])).join('')}</select>`;}
function listView(){
  let controls='';
  if(page==='recipes')controls=filterSelect('cuisine','Tất cả nền ẩm thực',{VIETNAMESE:'Món Việt',INTERNATIONAL:'Quốc tế'})+filterSelect('dishType','Tất cả loại món',dishTypes);
  if(page==='users')controls=filterSelect('role','Tất cả vai trò',{USER:'Người dùng',ADMIN:'Quản trị viên'})+filterSelect('status','Tất cả trạng thái',{ACTIVE:'Hoạt động',LOCKED:'Bị khóa',DELETED:'Đã xóa'});
  if(page==='reviews')controls=filterSelect('visible','Tất cả đánh giá',{true:'Đang hiển thị',false:'Đã ẩn'});
  const headers={
    recipes:['CÔNG THỨC','NỀN ẨM THỰC','LOẠI MÓN','CẬP NHẬT',''],
    ingredients:['NGUYÊN LIỆU','NHÓM (ID)','ĐƠN VỊ MẶC ĐỊNH','NGÀY TẠO',''],
    regions:['TÊN VÙNG MIỀN','MÃ',''], 'ingredient-categories':['TÊN NHÓM','MÃ',''],
    users:['NGƯỜI DÙNG','VAI TRÒ','TRẠNG THÁI','NGÀY TẠO',''],
    reviews:['NỘI DUNG','CÔNG THỨC (ID)','ĐÁNH GIÁ','HIỂN THỊ',''],
  };
  return `<section class="panel"><div class="filters"><label class="search">${icon('search')}<input id="search" type="search" placeholder="${page==='reviews'?'Tìm nội dung đánh giá…':'Tìm kiếm '+sections[page].title.toLowerCase()+'…'}" aria-label="Tìm kiếm" value="${e(search)}" maxlength="150"></label>${controls}${button('Tải lại','reload','refresh','small')}</div>
    <div class="table-wrap"><table><thead><tr>${headers[page].map(t=>`<th scope="col">${t||'<span class="muted">Thao tác</span>'}</th>`).join('')}</tr></thead><tbody id="list-body">${rowsView()}</tbody></table></div><div id="list-pagination">${paginationView()}</div></section>`;
}
function rowButton(label,action,id,ico) {return `<button class="icon-button" data-action="${action}" data-id="${Number(id)}" aria-label="${e(label)}" title="${e(label)}">${icon(ico)}</button>`;}
function rowsView() {
  if(!currentRows.length)return `<tr><td colspan="7">${empty(search?'Không tìm thấy kết quả':'Danh sách đang trống',search?'Thử đổi từ khóa hoặc bộ lọc.':'Thêm nội dung mới hoặc quay lại khi có dữ liệu.')}</td></tr>`;
  return currentRows.map(r=>{
    const edits=`<td><div class="row-actions">${rowButton('Sửa '+r.name,'edit',r.id,'edit')}${rowButton('Xóa '+r.name,'delete',r.id,'trash')}</div></td>`;
    if(page==='recipes')return `<tr><td><div class="cell-title">${safeUrl(r.imageUrl)?`<img class="thumb" src="${e(safeUrl(r.imageUrl))}" alt="" loading="lazy" referrerpolicy="no-referrer">`:`<span class="thumb">${icon('book')}</span>`}<div><strong>${e(r.name)}</strong><div class="subline">#${r.id} · ${e(r.slug)}</div></div></div></td><td>${badge(r.cuisine==='INTERNATIONAL'?'Quốc tế':'Việt Nam')}</td><td>${e(dishTypes[r.dishType]||r.dishType)}</td><td class="mono">${date(r.updatedAt||r.createdAt)}</td>${edits}</tr>`;
    if(page==='ingredients')return `<tr><td><strong>${e(r.name)}</strong><div class="subline">#${r.id}</div></td><td>${r.categoryId?`#${Number(r.categoryId)}`:'Chưa phân nhóm'}</td><td>${r.defaultUnit?badge(r.defaultUnit):'—'}</td><td class="mono">${date(r.createdAt)}</td>${edits}</tr>`;
    if(['regions','ingredient-categories'].includes(page))return `<tr><td><strong>${e(r.name)}</strong></td><td class="mono">#${r.id}</td>${edits}</tr>`;
    if(page==='users')return `<tr><td><strong>${e(r.fullName||'Chưa có tên')}</strong><div class="subline">${e(r.email||r.phone||'—')} · #${r.id}</div></td><td>${r.role==='ADMIN'?'Quản trị viên':'Người dùng'}</td><td>${badge({ACTIVE:'Hoạt động',LOCKED:'Bị khóa',DELETED:'Đã xóa'}[r.status]||r.status,r.status==='ACTIVE'?'good':r.status==='LOCKED'?'bad':'neutral')}</td><td class="mono">${date(r.createdAt)}</td><td><div class="row-actions">${buttonWithId('Chi tiết','detail-user',r.id)}${r.status==='ACTIVE'?buttonWithId(r.role==='ADMIN'?'Chuyển thành USER':'Chuyển thành ADMIN','role',r.id):''}${r.status!=='DELETED'&&r.id!==user.id?buttonWithId(r.status==='ACTIVE'?'Khóa':'Mở khóa','status',r.id):''}</div></td></tr>`;
    return `<tr><td class="comment-cell"><strong>${e(r.comment||'Không có nội dung chữ')}</strong><div class="subline">Người dùng #${r.userId} · ${date(r.createdAt)}</div></td><td>#${r.recipeId}</td><td>${n(r.rating)} / 5</td><td>${badge(r.visible?'Đang hiển thị':'Đã ẩn',r.visible?'good':'neutral')}</td><td>${buttonWithId(r.visible?'Ẩn đánh giá':'Hiện lại','visibility',r.id)}</td></tr>`;
  }).join('');
}
function buttonWithId(text,action,id) {return `<button class="button small" data-action="${action}" data-id="${Number(id)}">${e(text)}</button>`;}
function paginationView() {
  const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
  return `<div class="pagination"><span>${total?`${n((pageIndex-1)*PAGE_SIZE+1)}–${n(Math.min(pageIndex*PAGE_SIZE,total))} trong ${n(total)} bản ghi`:'0 bản ghi'}</span><div class="actions"><span>Trang ${pageIndex} / ${pages}</span><button class="button small" data-action="previous" ${pageIndex<=1?'disabled':''}>Trước</button><button class="button small" data-action="next" ${pageIndex>=pages?'disabled':''}>Sau</button></div></div>`;
}
function wireFilters() {
  const searchEl=document.querySelector('#search');
  if(searchEl&&!searchEl.dataset.bound) {
    searchEl.dataset.bound='1';
    searchEl.addEventListener('input',()=>{
      clearTimeout(searchTimer);search=searchEl.value;pageIndex=1;
      // Cancel old results immediately, not only after the debounce expires.
      epoch++;activeController?.abort();
      searchTimer=setTimeout(load,300);
    });
    document.querySelectorAll('[data-filter]').forEach(el=>el.addEventListener('change',()=>{
      if(el.value)filters[el.dataset.filter]=el.value;else delete filters[el.dataset.filter];pageIndex=1;load();
    }));
  }
}
function openDialog(title,content,footer='') {
  dialogEpoch++;
  focusBeforeDialog=document.activeElement;
  dialog.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${e(title)}</h2><button type="button" class="icon-button" data-action="close-dialog" aria-label="Đóng">${icon('close')}</button></div>${content}<div class="dialog-error" role="alert"></div>${footer}`;
  dialog.showModal();
}
function dialogError(error) {
  if(error.status===401){showError(error);return;}
  dialog.querySelector('.dialog-error').innerHTML=`<div class="error-box">${e(error.message)}</div>`;
}
function modalFooter(label='Lưu thay đổi') {return `<div class="dialog-foot">${button('Hủy','close-dialog')}<button type="submit" form="edit-form" class="button primary">${e(label)}</button></div>`;}
async function all(resource) {
  const rows=[];let index=1;
  do {
    const data=await api.request(`/admin/${resource}?limit=100&page=${index}`);
    rows.push(...data[resource]);
    if(rows.length >= data.pagination.total) return rows;
    index++;
  } while(index<=100);
  throw new Error('Danh mục quá lớn để tải trong một lần. Vui lòng thu gọn trước khi biên tập.');
}
async function editor(id) {
  const resource=page, config=sections[resource];
  openDialog(id?`Sửa ${config.singular}`:`Thêm ${config.singular}`,`<div class="dialog-body"><div class="loading">Đang tải biểu mẫu…</div></div>`);
  const thisDialog=dialogEpoch;
  try {
    const [existing,regions,categories,ingredients]=await Promise.all([
      id?api.request(`/admin/${resource}/${id}`):Promise.resolve({}),
      resource==='recipes'?all('regions'):Promise.resolve([]),
      resource==='ingredients'?all('ingredient-categories'):Promise.resolve([]),
      resource==='recipes'?all('ingredients'):Promise.resolve([]),
    ]);
    if(!dialog.open||resource!==page||thisDialog!==dialogEpoch)return;
    const record=existing[config.key]||{};
    let fields=field('Tên '+config.singular,'name',record.name,'text','required maxlength="200"');
    if(resource==='ingredients')fields+=selectField('Nhóm nguyên liệu','categoryId',option('','Chưa phân nhóm',record.categoryId)+categories.map(c=>option(c.id,c.name,record.categoryId)).join(''))+field('Đơn vị mặc định','defaultUnit',record.defaultUnit,'text','maxlength="30" placeholder="g, kg, ml, quả…"');
    if(resource==='recipes')fields+=`${field('Slug (đường dẫn duy nhất)','slug',record.slug,'text','required maxlength="150" pattern="[a-z0-9]+(-[a-z0-9]+)*"')}
      ${selectField('Vùng miền','regionId','<option value="">Chọn vùng miền</option>'+regions.map(r=>option(r.id,r.name,record.regionId)).join(''))}
      ${selectField('Nền ẩm thực','cuisine',option('VIETNAMESE','Việt Nam',record.cuisine||'VIETNAMESE')+option('INTERNATIONAL','Quốc tế',record.cuisine))}
      ${selectField('Loại món','dishType',Object.entries(dishTypes).map(([key,label])=>option(key,label,record.dishType||'OTHER')).join(''))}
      ${field('Link hướng dẫn nguồn','sourceUrl',record.sourceUrl,'url','required placeholder="https://…"')}
      <div class="span-two">${field('URL ảnh HTTPS / đường dẫn ảnh đã tải lên','imageUrl',record.imageUrl,'text','placeholder="https://…" maxlength="2000"')}</div>
      <label class="field span-two"><span>Tải ảnh từ máy</span><input name="imageFile" type="file" accept="image/jpeg,image/png,image/webp" aria-label="Tải ảnh từ máy"><small>JPEG, PNG hoặc WebP, tối đa 5 MB. Ảnh chỉ gắn với công thức sau khi lưu.</small><span id="upload-status" role="status"></span></label>
      <label class="field span-two"><span>Ghi chú định lượng</span><textarea name="quantityNotes" rows="2" maxlength="5000">${e(record.quantityNotes)}</textarea></label>
      <div class="span-two"><h3>Thành phần công thức</h3><p class="ingredient-legend">Tên nguyên liệu · Lượng · Đơn vị. Nếu nguồn không ghi lượng, để trống và ghi nguyên văn ở dòng bên dưới.</p><div id="ingredient-rows"></div>${button('Thêm nguyên liệu','add-ingredient','plus','small')}</div>`;
    dialog.querySelector('.dialog-body').outerHTML=`<div class="dialog-body"><form id="edit-form"><div class="form-grid">${fields}</div></form></div>`;
    dialog.insertAdjacentHTML('beforeend',modalFooter(id?'Lưu thay đổi':'Tạo mới'));
    const form=dialog.querySelector('#edit-form');
    if(resource==='recipes') {
      form.elements.imageFile.addEventListener('change',async()=>{
        const file=form.elements.imageFile.files[0];if(!file)return;
        const status=form.querySelector('#upload-status'),submit=dialog.querySelector('[type=submit]');
        if(file.size>5*1024*1024||!['image/jpeg','image/png','image/webp'].includes(file.type)){dialogError(new Error('Chọn ảnh JPEG, PNG hoặc WebP tối đa 5 MB.'));form.elements.imageFile.value='';return;}
        submit.disabled=true;status.textContent='Đang tải ảnh lên…';
        try{
          const body=new FormData();body.append('image',file);
          const result=await api.request('/uploads/images',{method:'POST',body});
          if(!form.isConnected)return;
          form.elements.imageUrl.value=result.image.url;
          status.textContent='Đã tải ảnh lên. Lưu công thức để áp dụng.';
        }catch(error){if(form.isConnected){status.textContent='Chưa tải được ảnh.';dialogError(error);}}
        finally{if(form.isConnected)submit.disabled=false;}
      });
      const addRow=(item={})=>{
        const row=document.createElement('div');row.className='ingredient-row';
        row.innerHTML=`<select name="ingredientId" required aria-label="Nguyên liệu"><option value="">Chọn nguyên liệu</option>${ingredients.map(i=>option(i.id,i.name,item.ingredientId)).join('')}</select><input type="number" name="quantity" min="0.01" max="99999999.99" step="0.01" value="${e(item.quantity)}" placeholder="Lượng" aria-label="Lượng"><input name="unit" required maxlength="30" value="${e(item.unit||'g')}" aria-label="Đơn vị" placeholder="Đơn vị"><button type="button" class="icon-button remove-ingredient" aria-label="Bỏ nguyên liệu">${icon('close')}</button><textarea name="measureText" rows="1" maxlength="500" placeholder="Định lượng nguyên văn theo nguồn (bắt buộc nếu thiếu lượng)" aria-label="Định lượng nguyên văn">${e(item.measureText)}</textarea>`;
        row.querySelector('.remove-ingredient').addEventListener('click',()=>row.remove());
        row.querySelector('select').addEventListener('change',event=>{const found=ingredients.find(i=>String(i.id)===event.target.value);if(found?.defaultUnit)row.querySelector('[name=unit]').value=found.defaultUnit;});
        form.querySelector('#ingredient-rows').append(row);
      };
      (record.ingredients?.length?record.ingredients:[{}]).forEach(addRow);
      form.querySelector('[data-action=add-ingredient]').addEventListener('click',()=>{if(form.querySelectorAll('.ingredient-row').length>=200){toast('Tối đa 200 thành phần.');return;}addRow();});
      const nameInput=form.elements.name,slugInput=form.elements.slug;
      nameInput.addEventListener('input',()=>{if(!id&&!slugInput.dataset.edited)slugInput.value=slug(nameInput.value);});
      slugInput.addEventListener('input',()=>{slugInput.dataset.edited='1';});
    }
    form.addEventListener('submit',async event=>{
      event.preventDefault();const submit=dialog.querySelector('[type=submit]');submit.disabled=true;
      try {
        const values=new FormData(form),data={name:values.get('name').trim()};
        if(resource==='ingredients')Object.assign(data,{categoryId:values.get('categoryId')?Number(values.get('categoryId')):null,defaultUnit:values.get('defaultUnit').trim()||null});
        if(resource==='recipes'){
          Object.assign(data,{slug:values.get('slug'),regionId:Number(values.get('regionId')),cuisine:values.get('cuisine'),dishType:values.get('dishType'),sourceUrl:values.get('sourceUrl'),imageUrl:values.get('imageUrl').trim()||null,quantityNotes:values.get('quantityNotes').trim()||null});
          data.ingredients=[...form.querySelectorAll('.ingredient-row')].map(row=>({
            ingredientId:Number(row.querySelector('[name=ingredientId]').value),
            quantity:row.querySelector('[name=quantity]').value===''?null:Number(row.querySelector('[name=quantity]').value),
            unit:row.querySelector('[name=unit]').value.trim(),measureText:row.querySelector('[name=measureText]').value.trim()||null,
          }));
          if(!data.regionId)throw new Error('Chọn vùng miền cho công thức.');
          if(!data.ingredients.length)throw new Error('Cần ít nhất một nguyên liệu.');
          if(new Set(data.ingredients.map(i=>i.ingredientId)).size!==data.ingredients.length)throw new Error('Mỗi nguyên liệu chỉ được xuất hiện một lần.');
          if(data.ingredients.some(i=>i.quantity===null&&!i.measureText))throw new Error('Nguyên liệu chưa có lượng cần ghi nguyên văn định lượng nguồn.');
        }
        await api.request(`/admin/${resource}${id?'/'+id:''}`,{method:id?'PUT':'POST',body:JSON.stringify(data)});
        dialog.close();toast('Đã lưu '+config.singular+'.');await load();
      }catch(error){dialogError(error);submit.disabled=false;}
    });
    form.querySelector('input').focus();
  }catch(error){dialogError(error);const loader=dialog.querySelector('.loading');if(loader)loader.remove();}
}
async function confirmAction(title,description,path,method,data,onSuccess) {
  openDialog(title,`<div class="dialog-body"><p>${e(description)}</p><p class="notice spaced">Thao tác chỉ thực hiện khi xác nhận. Bản ghi đang được sử dụng có thể không xóa được.</p></div>`,`<div class="dialog-foot">${button('Hủy','close-dialog')}<button class="button danger" id="confirm-action">Xác nhận</button></div>`);
  dialog.querySelector('#confirm-action').addEventListener('click',async event=>{
    event.target.disabled=true;
    try{await api.request(path,{method,...(data?{body:JSON.stringify(data)}:{})});dialog.close();if(onSuccess){await onSuccess();return;}toast('Đã cập nhật.');await load();}
    catch(error){dialogError(error);event.target.disabled=false;}
  });
}
function changePassword() {
  openDialog('Đổi mật khẩu',`<div class="dialog-body"><form id="edit-form">${field('Mật khẩu hiện tại','currentPassword','','password','required autocomplete="current-password" maxlength="72"')}${field('Mật khẩu mới','newPassword','','password','required autocomplete="new-password" minlength="8" maxlength="72"')}${field('Nhập lại mật khẩu mới','confirmPassword','','password','required autocomplete="new-password" maxlength="72"')}<p class="notice">Đổi mật khẩu sẽ thu hồi các phiên đăng nhập. Anh cần đăng nhập lại sau khi đổi.</p></form></div>`,modalFooter('Đổi mật khẩu'));
  dialog.querySelector('#edit-form').addEventListener('submit',async event=>{
    event.preventDefault();const data=Object.fromEntries(new FormData(event.currentTarget));
    if(data.newPassword!==data.confirmPassword){dialogError(new Error('Mật khẩu mới nhập lại chưa khớp.'));return;}
    const submit=dialog.querySelector('[type=submit]');submit.disabled=true;
    try{await api.request('/auth/change-password',{method:'PUT',body:JSON.stringify({currentPassword:data.currentPassword,newPassword:data.newPassword})});api.clear();user=null;dialog.close();renderLogin('Đã đổi mật khẩu. Vui lòng đăng nhập lại.');}
    catch(error){dialogError(error);submit.disabled=false;}
  });
}
app.addEventListener('click',handleAction);dialog.addEventListener('click',handleAction);
dialog.addEventListener('close',()=>{dialogEpoch++;focusBeforeDialog?.focus?.();});
async function handleAction(event) {
  const target=event.target.closest('[data-action]');if(!target)return;
  const action=target.dataset.action,id=Number(target.dataset.id),row=currentRows.find(r=>r.id===id);
  try{
    if(action==='toggle-password'){const input=app.querySelector('[name=password]');input.type=input.type==='password'?'text':'password';target.textContent=input.type==='password'?'Hiện':'Ẩn';target.setAttribute('aria-label',input.type==='password'?'Hiện mật khẩu':'Ẩn mật khẩu');}
    if(action==='reload')await load();
    if(action==='previous'){pageIndex--;await load();}
    if(action==='next'){pageIndex++;await load();}
    if(action==='create')await editor();
    if(action==='edit')await editor(id);
    if(action==='delete'&&row)await confirmAction(`Xóa ${sections[page].singular}?`,`“${row.name}” sẽ được xóa khỏi danh mục. Không thể hoàn tác trên giao diện.`,`/admin/${page}/${id}`,'DELETE');
    if(action==='status'&&row)await confirmAction(row.status==='ACTIVE'?'Khóa tài khoản?':'Mở khóa tài khoản?',`${row.fullName||row.email||'#'+id}${row.status==='ACTIVE'?' sẽ bị thu hồi mọi phiên và không thể đăng nhập.':' có thể đăng nhập trở lại.'}`,`/admin/users/${id}/status`,'PATCH',{status:row.status==='ACTIVE'?'LOCKED':'ACTIVE'});
    if(action==='role'&&row){
      const role=row.role==='ADMIN'?'USER':'ADMIN';
      await confirmAction(`Chuyển thành ${role}?`,`${row.email||row.fullName||'#'+id} sẽ có quyền ${role}. Mọi phiên hiện tại của tài khoản này sẽ bị thu hồi, cần đăng nhập lại. Không thể hạ quyền quản trị viên hoạt động cuối cùng.`,`/admin/users/${id}/role`,'PATCH',{role},
        row.id===user.id?()=>{api.clear();user=null;renderLogin('Đã chuyển sang USER. Vui lòng đăng nhập tại cổng người dùng.');}:null);
    }
    if(action==='visibility'&&row)await confirmAction(row.visible?'Ẩn đánh giá?':'Hiện lại đánh giá?',row.comment||'Đánh giá không có nội dung chữ.',`/admin/reviews/${id}/visibility`,'PATCH',{visible:!row.visible});
    if(action==='detail-user'&&row)openDialog('Thông tin người dùng',`<div class="dialog-body">${info('Họ và tên',row.fullName)}${info('Email',row.email)}${info('Điện thoại',row.phone)}${info('Vai trò',row.role)}${info('Trạng thái',row.status)}${info('Ngày tạo',date(row.createdAt))}</div>`,`<div class="dialog-foot">${button('Đóng','close-dialog')}</div>`);
    if(action==='close-dialog')dialog.close();
    if(action==='password')changePassword();
    if(action.startsWith('go-'))location.hash=action.slice(3);
    if(action==='menu'||action==='close-menu'){const open=action==='menu'&&!app.querySelector('.sidebar').classList.contains('open');app.querySelector('.sidebar').classList.toggle('open',open);app.querySelector('.mobile-scrim').classList.toggle('open',open);app.querySelector('.menu-toggle').setAttribute('aria-expanded',String(open));}
    if(action==='logout'){
      target.disabled=true;
      let message='';
      try{await api.logout();}catch{message='Đã thoát trên trình duyệt. Chưa xác nhận thu hồi phiên trên máy chủ do lỗi mạng.';}
      user=null;dialog.close();renderLogin(message);
    }
  }catch(error){if(dialog.open)dialogError(error);else showError(error);}
}
window.addEventListener('hashchange',()=>{dialog.close();clearTimeout(searchTimer);navigateFromHash();});
renderLogin();
