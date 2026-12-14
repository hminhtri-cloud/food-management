export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const num = value => new Intl.NumberFormat('vi-VN', {maximumFractionDigits:2}).format(Number(value) || 0);
export const types = {SAVORY:'Món mặn',SOUP:'Canh / súp',VEGETABLE:'Rau / xào',SALAD:'Gỏi / salad',STAPLE:'Cơm / bún / mì',SNACK:'Ăn nhẹ',DESSERT:'Tráng miệng',DRINK:'Đồ uống',OTHER:'Món khác'};
export const meals = {BREAKFAST:'Bữa sáng',LUNCH:'Bữa trưa',DINNER:'Bữa tối',SNACK:'Bữa phụ'};
export const groups = {FRUIT:'Trái cây',VEGETABLE:'Rau củ',MEAT:'Thịt',SEAFOOD:'Hải sản',DAIRY:'Sữa / trứng',STAPLE:'Gạo / gia vị',OTHER:'Khác'};
export const today = () => { const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
export const addDays = (value,n) => { const d=new Date(value+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+Number(n));return d.toISOString().slice(0,10); };
export const dayLabel = value => value ? new Date(String(value).slice(0,10)+'T12:00:00Z').toLocaleDateString('vi-VN') : 'Không ghi hạn';
export const timestamp = value => value ? new Date(value).toLocaleString('vi-VN') : '—';
export function safeUrl(value) {
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(value || '')) return value;
  try {const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';} catch {return '';}
}
export class ApiError extends Error {
  constructor(message,status=0) {super(message);this.status=status;}
}
// Session credentials are deliberately not written to browser storage.
export function createApi(fetcher=globalThis.fetch.bind(globalThis)) {
  let access='',refresh='',generation=0,pending=null;
  const read=async r=>{const d=await r.json().catch(()=>({}));if(!r.ok)throw new ApiError(d.message||`Yêu cầu thất bại (${r.status})`,r.status);return d;};
  const send=(path,o={})=>fetcher('/api'+path,{...o,cache:'no-store',credentials:'omit',headers:{...(o.body&&!(o.body instanceof FormData)?{'Content-Type':'application/json'}:{}),...(access?{Authorization:'Bearer '+access}:{}),...o.headers}});
  async function request(path,o={}) {
    const start=generation;
    try {
      let r=await send(path,o);
      if(r.status===401&&refresh&&!path.startsWith('/auth/')) {
        if(!pending)pending=(async()=>{
          const data=await read(await send('/auth/refresh',{method:'POST',body:JSON.stringify({refreshToken:refresh})}));
          if(start!==generation)throw new ApiError('Phiên đã thay đổi. Đăng nhập lại nhé.',401);
          access=data.accessToken;
        })().finally(()=>{pending=null;});
        await pending;
        if(start!==generation)throw new ApiError('Phiên đã kết thúc.',401);
        r=await send(path,o);
      }
      const d=await read(r);
      if(start!==generation)throw new ApiError('Phiên đã thay đổi.',401);
      return d;
    } catch(e) {
      if(e instanceof TypeError)throw new ApiError('Mất kết nối. Nội dung vẫn được giữ; kiểm tra kết quả trước khi gửi lại.',0);
      throw e;
    }
  }
  return {
    request,
    async login(identifier,password) {
      const d=await request('/auth/login',{method:'POST',body:JSON.stringify({identifier,password,deviceName:'Bếp Nhà User Web'})});
      if(d.user?.role!=='USER')throw new ApiError('Đây là trang người dùng. Anh dùng cổng quản trị cho tài khoản ADMIN nhé.',403);
      generation++;access=d.accessToken;refresh=d.refreshToken;return d.user;
    },
    async logout() {const token=refresh;generation++;access='';refresh='';if(token)await request('/auth/logout',{method:'POST',body:JSON.stringify({refreshToken:token})});},
    clear(){generation++;access='';refresh='';},
  };
}
// Freeze idempotent writes after the first send. Ambiguous failures must replay
// the identical body/key; a new intent must be opened explicitly.
export function intent(path,method='POST') {
  const key=crypto.randomUUID();let frozen;
  return (api,body)=>{
    const serialized=JSON.stringify(body);
    if(frozen!==undefined&&serialized!==frozen)throw new ApiError('Yêu cầu trước chưa rõ kết quả. Giữ nguyên nội dung để gửi lại, hoặc kiểm tra lịch sử trước khi tạo thao tác mới.',409);
    frozen=serialized;
    return api.request(path,{method,headers:{'Idempotency-Key':key},body:frozen}).catch(e=>{
      if([400,404,422].includes(e.status))frozen=undefined;
      throw e;
    });
  };
}
export async function allPages(api,path,key) {
  const rows=[];let page=1,result;
  do {result=await api.request(`${path}${path.includes('?')?'&':'?'}page=${page}&limit=100`);rows.push(...(result[key]||[]));page++;}
  while(result.pagination&&page<=result.pagination.totalPages);
  return rows;
}
