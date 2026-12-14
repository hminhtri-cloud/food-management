import {esc,num,today,addDays,dayLabel,timestamp,safeUrl,allPages} from './core.mjs';
export function extras(ctx) {
  const {api,get,write,go,route,title,content,openDialog,closeDialog,confirmAction,notify,button,field,select,ingredientSelect,expiry,expiryValue,stockForm,stockLabel,empty,shareText}=ctx;
  const actions={};
  let householdId=null;
  function simpleForm(name,html,path,method='PUT',transform=d=>d,onDone=route) {
    openDialog(name,html,async(data,form)=>{
      const result=await write(path,await transform(data,form),method);
      closeDialog();notify(result.message||'Đã lưu');
      await onDone(result);
    });
  }
  actions.profile=async()=>{
    const u=(await get('/settings/profile')).user;
    openDialog('Hồ sơ',`${field('Tên hiển thị','fullName',u.full_name||'','text','required maxlength="100"')}<label class="file-label">Ảnh đại diện (không bắt buộc)<input type="file" name="avatar" accept="image/jpeg,image/png,image/webp"></label><p class="muted">Ảnh tải lên backend, không gửi Gemini. Tối đa 5 MB.</p>`,async(data,form)=>{
      const body={fullName:data.fullName},file=form.elements.avatar.files[0];
      if(file){if(file.size>5*1024*1024)throw Error('Ảnh vượt 5 MB');const image=new FormData();image.append('image',file);const d=await api.request('/uploads/images',{method:'POST',body:image});body.avatarUrl=d.asset?.url||d.image?.url;if(!body.avatarUrl)throw Error('Không nhận được URL ảnh tải lên.');}
      await write('/settings/profile',body,'PUT');ctx.updateUser({fullName:data.fullName});closeDialog();notify('Đã cập nhật hồ sơ');await route();
    });
  };
  actions.preferences=async()=>{
    const [p,pantry]=await Promise.all([get('/preferences'),get('/pantry-settings')]);
    const names=Object.fromEntries([['','Chưa chọn'],...ctx.regions().map(i=>[i.name,i.name])]);
    openDialog('Khẩu vị & gia vị',`${select('Vùng khẩu vị mặc định','defaultRegion',names,p.defaultRegion||'')}${field('Dị ứng — phân cách bằng dấu phẩy','allergies',(p.allergies||[]).join(', '))}${field('Nguyên liệu kiêng — phân cách bằng dấu phẩy','excludedIngredients',(p.excludedIngredients||[]).join(', '))}<label class="check"><input type="checkbox" name="pantryEnabled" ${pantry.pantryEnabled?'checked':''}> Coi gia vị cơ bản có sẵn (gồm đường trắng)</label><p class="notice">Không tạo kho giả. Tắt lựa chọn này nếu muốn tính cả lượng gia vị trong tủ.</p>`,async data=>{
      const split=v=>v.split(',').map(x=>x.trim()).filter(Boolean);
      await write('/preferences',{defaultRegion:data.defaultRegion||null,allergies:split(data.allergies),excludedIngredients:split(data.excludedIngredients)},'PUT');
      await write('/pantry-settings',{pantryEnabled:!!data.pantryEnabled},'PUT');
      closeDialog();notify('Đã lưu khẩu vị và gia vị');
    });
  };
  actions.password=()=>simpleForm('Đổi mật khẩu',`${field('Mật khẩu hiện tại','currentPassword','','password','required autocomplete="current-password"')}${field('Mật khẩu mới','newPassword','','password','required minlength="6" autocomplete="new-password"')}`,'/auth/change-password','PUT',d=>d,()=>{notify('Mật khẩu đã đổi. Các phiên có thể cần đăng nhập lại.');});
  // Contact needs a dynamic path, rather than forwarding the kind to the API.
  actions.contact=()=>openDialog('Đổi email / số điện thoại',`${select('Loại liên hệ','kind',{email:'Email',phone:'Số điện thoại'})}${field('Liên hệ mới','value','','text','required')}${field('Mật khẩu hiện tại','currentPassword','','password','required autocomplete="current-password"')}`,async data=>{
    await write('/settings/'+data.kind,{[data.kind]:data.value,currentPassword:data.currentPassword},'PUT');
    closeDialog();notify('Đã đổi liên hệ. Đăng nhập lại để cập nhật đúng thông tin tài khoản.');await route();
  });
  actions.verify=()=>openDialog('Xác minh liên hệ',`${select('Kênh nhận OTP','channel',{EMAIL:'Email hiện tại',SMS:'Số điện thoại hiện tại'})}${button('Gửi mã OTP','send-verify')}${field('OTP 6 số','otp','','text','required pattern="[0-9]{6}" inputmode="numeric"')}<p class="muted">Phụ thuộc cấu hình email/SMS của server. Không gửi lại liên tục.</p>`,async data=>{
    await write('/auth/verification/confirm',data);closeDialog();notify('Đã xác minh liên hệ');await route();
  });
  actions['send-verify']=async()=>{
    const channel=document.querySelector('dialog [name=channel]').value;
    const d=await write('/auth/verification/request',{channel});notify(d.message);
  };
  actions['logout-all']=()=>simpleForm('Đăng xuất mọi thiết bị',field('Mật khẩu hiện tại','currentPassword','','password','required'),'/auth/logout-all','POST',d=>d,()=>{api.clear();location.reload();});
  actions['delete-account']=()=>simpleForm('Xóa tài khoản',`<p class="error">Tài khoản sẽ bị vô hiệu hóa. Chuyển quyền hoặc xóa gia đình anh sở hữu trước. Chỉ tiếp tục nếu chắc chắn.</p>${field('Mật khẩu xác nhận','password','','password','required')}`,'/settings/delete-account','DELETE',d=>d,()=>{api.clear();location.reload();});
  async function sessions() {
    title('Phiên đăng nhập','Thu hồi phiên trên thiết bị không còn dùng.');
    const d=await get('/auth/sessions');
    content().innerHTML=(d.sessions||[]).map(s=>`<div class="row"><div class="grow"><h3>${esc(s.deviceName||'Thiết bị')}${s.current?' · Phiên hiện tại':''}</h3><p>${timestamp(s.lastUsedAt||s.createdAt)}</p></div>${button('Thu hồi','revoke-session','secondary',`data-id="${s.id}"`)}</div>`).join('')||empty('Không có phiên đang hoạt động.');
  }
  actions['revoke-session']=el=>confirmAction('Thu hồi phiên?', 'Thiết bị đó cần đăng nhập lại.',async()=>{await api.request('/auth/sessions/'+el.dataset.id,{method:'DELETE'});});
  async function notifications() {
    title('Cài đặt nhắc hạn','Web hiển thị danh sách nhắc hạn; chưa đăng ký Web Push nền.');
    const s=(await get('/settings/notifications')).settings;
    content().innerHTML=`<p class="notice">Cài đặt này dùng chung tài khoản với Android. Push FCM nền hiện chỉ có thiết bị Android/iOS được backend hỗ trợ; web không giả đăng ký thành Android.</p>${button('Sửa lịch nhắc','notification-edit','')}<div class="card"><p>${s.enabled?'Đang bật':'Đang tắt'} · ${esc(s.reminderTime)} · ${esc(s.timezone)}</p><p>Nhắc trước ${s.daysBefore} ngày</p><a href="#reminders">Xem nguyên liệu sắp hết hạn</a></div>`;
    actions['notification-edit']=()=>simpleForm('Lịch nhắc hạn',`<label class="check"><input type="checkbox" name="enabled" ${s.enabled?'checked':''}>Bật lịch nhắc trên thiết bị đã đăng ký</label>${field('Giờ nhắc','reminderTime',s.reminderTime,'time','required')}${field('Múi giờ IANA','timezone',s.timezone,'text','required')}${field('Số ngày báo trước','daysBefore',s.daysBefore,'number','required min="0" max="30" step="1"')}`,'/settings/notifications','PUT',d=>({...d,enabled:!!d.enabled,daysBefore:Number(d.daysBefore)}));
  }
  async function waste() {
    title('Hao hụt & điều chỉnh','Không cộng g, ml và bó thành một số thiếu ý nghĩa.');
    let from=addDays(today(),-29),to=today();
    content().innerHTML=`<div class="split">${field('Từ ngày','from',from,'date')}${field('Đến ngày','to',to,'date')}</div>${button('Xem thống kê','waste-load','')}<div id="waste-result"></div>`;
    async function load(){
      from=document.querySelector('[name=from]').value;to=document.querySelector('[name=to]').value;
      const [d,history]=await Promise.all([get(`/statistics/food-waste?from=${from}&to=${to}`),allPages(api,`/fridge/adjustments?from=${from}&to=${to}`,'adjustments')]);
      const target=document.querySelector('#waste-result');if(!target)return;
      target.innerHTML=`<h2>${d.discardEvents} lần bỏ đi</h2>${d.groups.map(g=>`<div class="row"><div><h3>${num(g.quantity)} ${esc(g.unit)} · ${esc(g.categoryName||'Khác')}</h3><p>${dayLabel(g.date)} · ${esc(g.reason)}</p></div></div>`).join('')||empty('Chưa có ghi nhận bỏ đi trong khoảng ngày.')}<h2>Lịch sử điều chỉnh</h2>${history.map(i=>`<div class="row"><div><h3>${esc(i.ingredient_name)} · ${num(i.quantity)} ${esc(i.unit)}</h3><p>${timestamp(i.created_at)} · ${esc(i.reason)} · ${esc(i.note||'')}</p></div></div>`).join('')}`;
    }
    actions['waste-load']=load;await load();
  }
  async function families() {
    title('Gia đình & tủ chung','Tủ chung tách biệt; gợi ý và nấu hiện vẫn dùng tủ cá nhân.');
    const d=await get('/households');householdId=null;
    content().innerHTML=`<div class="actions">${button('Tạo gia đình','family-create','')}${button('Tham gia bằng mã','family-join')}</div>${d.households.map(h=>`<button class="row row-link" data-act="family-open" data-id="${h.id}"><div><h3>${esc(h.name)}</h3><p>${h.memberCount} thành viên${h.ownerId===ctx.user().id?' · Anh là chủ':''}</p></div></button>`).join('')||empty('Anh chưa có gia đình nào.')}`;
  }
  actions['family-create']=()=>simpleForm('Tạo gia đình',field('Tên gia đình','name','','text','required maxlength="100"'),'/households','POST',d=>d,async d=>household(d.household.id));
  actions['family-join']=()=>simpleForm('Tham gia gia đình',field('Mã mời 24 ký tự','inviteCode','','text','required minlength="24" maxlength="24"'),'/households/join','POST',d=>d,async d=>household(d.household.id));
  actions['family-open']=el=>household(Number(el.dataset.id));
  async function household(id) {
    householdId=Number(id);
    const [d,stock]=await Promise.all([get(`/households/${id}`),get(`/households/${id}/fridge`)]);
    const owner=d.household.ownerId===ctx.user().id;
    title(d.household.name,'Tủ chung của gia đình, không trộn với tủ cá nhân.');
    content().innerHTML=`<div class="actions">${button('Thêm nguyên liệu','family-stock-add','')}${owner?button('Mời thành viên','family-invite')+button('Đổi tên','family-rename')+button('Thu hồi mã mời','family-revoke'):button('Rời gia đình','family-leave')}${button('Danh sách gia đình','family-list','ghost')}</div><h2>Tủ chung</h2>${stock.ingredients.map(i=>`<div class="row"><button class="row-link grow" data-act="family-stock-edit" data-id="${i.id}"><h3>${esc(i.name)} · ${num(i.quantity)} ${esc(i.unit)}</h3></button>${stockLabel(i)}</div>`).join('')||empty('Tủ chung đang trống.')}<h2>Thành viên</h2>${d.members.map(m=>`<div class="row"><div class="grow">${esc(m.fullName||'Thành viên #'+m.id)}${m.id===d.household.ownerId?' · Chủ gia đình':''}</div>${owner&&m.id!==d.household.ownerId?button('Chuyển chủ','family-transfer','ghost',`data-id="${m.id}"`)+button('Xóa','family-member-remove','ghost',`data-id="${m.id}"`):''}</div>`).join('')}${owner?button('Xóa gia đình và tủ chung','family-delete','ghost'):''}`;
    actions['family-stock-add']=()=>stockForm(null,id);
    actions['family-stock-edit']=el=>stockForm(stock.ingredients.find(i=>i.id===Number(el.dataset.id)),id);
    actions['family-rename']=()=>simpleForm('Đổi tên gia đình',field('Tên mới','name',d.household.name,'text','required maxlength="100"'),`/households/${id}`,'PATCH',d=>d,()=>household(id));
  }
  actions['family-list']=families;
  actions['family-invite']=async()=>{const d=await write(`/households/${householdId}/invite`);await shareText('Mã mời gia đình',`${d.inviteCode}\nCó hiệu lực đến ${timestamp(d.expiresAt)}. Mã cũ bị thay thế.`);};
  actions['family-revoke']=()=>confirmAction('Thu hồi mã mời?','Mã hiện tại sẽ không còn dùng được.',()=>api.request(`/households/${householdId}/invite`,{method:'DELETE'}));
  actions['family-leave']=()=>confirmAction('Rời gia đình?','Anh sẽ không truy cập được tủ chung này.',()=>api.request(`/households/${householdId}/members/${ctx.user().id}`,{method:'DELETE'}));
  actions['family-member-remove']=el=>confirmAction('Xóa thành viên?', 'Thành viên mất quyền truy cập tủ chung ngay.',()=>api.request(`/households/${householdId}/members/${el.dataset.id}`,{method:'DELETE'}));
  actions['family-transfer']=el=>confirmAction('Chuyển quyền chủ gia đình?', 'Sau chuyển, quyền quản lý thuộc thành viên này. Mã mời cũ bị thu hồi.',()=>write(`/households/${householdId}/transfer`,{userId:Number(el.dataset.id)}));
  actions['family-delete']=()=>confirmAction('Xóa gia đình?', 'Xóa cả tủ chung. Không ảnh hưởng tủ cá nhân.',()=>api.request(`/households/${householdId}`,{method:'DELETE'}));
  return {actions,families,household,sessions,notifications,waste};
}
