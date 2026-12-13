export const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const number = value => new Intl.NumberFormat('vi-VN').format(Number(value) || 0);
export const date = value => value ? new Intl.DateTimeFormat('vi-VN', {dateStyle:'medium'}).format(new Date(value)) : '—';
export const dishTypes = {SAVORY:'Món mặn', SOUP:'Canh / súp', VEGETABLE:'Rau / món xào rau', SALAD:'Gỏi / salad', STAPLE:'Cơm / bún / mì', SNACK:'Ăn nhẹ / khai vị', DESSERT:'Tráng miệng', DRINK:'Đồ uống', OTHER:'Món khác'};
export function safeUrl(value) {
  if (typeof value !== 'string') return '';
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(value)) return value;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''; } catch { return ''; }
}
export function slug(value) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[đĐ]/g,'d').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,150);
}
export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}
// Tokens live only in this tab's memory. No browser storage or credentials in HTML.
export function createApi(fetcher = globalThis.fetch.bind(globalThis)) {
  let access = '', refresh = '', generation = 0, pendingRefresh = null;
  const read = async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new ApiError(data.message || data.error?.message || `Yêu cầu không thành công (${response.status})`, response.status);
    return data;
  };
  const send = (path, options = {}) => fetcher(`/api${path}`, {...options, credentials:'omit', cache:'no-store',
    headers:{...(options.body && !(options.body instanceof FormData) ? {'Content-Type':'application/json'} : {}), ...(access ? {Authorization:`Bearer ${access}`} : {}), ...options.headers}});
  async function request(path, options = {}) {
    const start = generation;
    let response;
    try {
      response = await send(path, options);
      if (response.status === 401 && refresh && !path.startsWith('/auth/')) {
        if (!pendingRefresh) {
          pendingRefresh = (async () => {
            const result = await read(await send('/auth/refresh', {method:'POST',body:JSON.stringify({refreshToken:refresh})}));
            if (start !== generation) throw new ApiError('Phiên đã thay đổi. Vui lòng đăng nhập lại.',401);
            access = result.accessToken;
          })().finally(() => { pendingRefresh = null; });
        }
        await pendingRefresh;
        if (start !== generation) throw new ApiError('Phiên đã kết thúc.',401);
        response = await send(path, options);
      }
      const data = await read(response);
      if (start !== generation) throw new ApiError('Phiên đã thay đổi.',401);
      return data;
    } catch (error) {
      if (error instanceof TypeError) throw new ApiError('Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại; thao tác chưa được tự gửi lại.',0);
      throw error;
    }
  }
  return {
    request,
    async login(identifier, password) {
      const data = await request('/auth/login', {method:'POST',body:JSON.stringify({identifier,password,deviceName:'Bếp Nhà Admin Web'})});
      if (data.user?.role !== 'ADMIN') throw new ApiError('Tài khoản không có quyền quản trị.',403);
      generation++; access = data.accessToken; refresh = data.refreshToken;
      return data.user;
    },
    async logout() {
      const token = refresh;
      generation++; access = ''; refresh = '';
      if (token) await request('/auth/logout', {method:'POST',body:JSON.stringify({refreshToken:token})});
    },
    clear() { generation++; access = ''; refresh = ''; },
  };
}
