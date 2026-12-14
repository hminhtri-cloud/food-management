// Presentation only. Never changes pantry, allergy, stock or cooking rules.
import {esc,num} from './core.mjs';
const nameOf=i=>String(i?.name||'').toLocaleLowerCase('vi').trim();
export function isSeasoning(i) {
  return !!(i.isPantryStaple||i.is_pantry_staple||i.assumedPantry)||
    /gia vị/i.test(i.categoryName||i.category_name||'')||
    /^(muối|đường|bột ngọt|hạt nêm|bột nêm|nước mắm|nước tương|dầu hào|dầu ăn|dầu màu điều|tiêu|hạt tiêu|tỏi|hành tím|gừng|ớt)( |$)/u.test(nameOf(i));
}
export function ingredientRows(items,servings=1) {
  const spices=items.filter(isSeasoning),main=items.filter(i=>!isSeasoning(i));
  const row=i=>`<div class="row"><div class="grow"><h3>${esc(i.name)}</h3><p>${i.quantity==null?esc(i.measureText&&!/^gia vị\s*:/i.test(i.measureText)?i.measureText:'Theo khẩu vị'):num(i.quantity*servings)+' '+esc(i.unit)}</p></div><small>${i.assumedPantry?'Có sẵn':`Trong tủ ${num(i.availableQuantity)} ${esc(i.unit)}`}</small></div>`;
  return main.map(row).join('')+(spices.length?`<div class="row seasoning-group"><div class="grow"><h3>Gia vị</h3><p>${spices.map(i=>esc(i.name)).join(', ')}</p><details><summary>Xem lượng và tình trạng gia vị</summary>${spices.map(row).join('')}<small>“Có sẵn” theo cài đặt gia vị của anh; không phải lượng đã nhập tủ.</small></details></div></div>`:'');
}
export const stockGroups={RAW:'Đồ sống',FRESH:'Rau / trái cây tươi',SEASONING:'Gia vị',DRY:'Đồ khô',DAIRY:'Sữa / trứng',OTHER:'Khác'};
export function stockGroup(i) {
  if(isSeasoning(i))return 'SEASONING';
  if(['MEAT','SEAFOOD'].includes(i.display_group))return 'RAW';
  if(['FRUIT','VEGETABLE'].includes(i.display_group))return 'FRESH';
  return i.display_group==='STAPLE'?'DRY':i.display_group==='DAIRY'?'DAIRY':'OTHER';
}
// Defaults are editable reminders for NEW stock, not safety guarantees or
// retroactive dates. Conditions/sources are documented in docs/food-storage.md.
export function storageSuggestion(i) {
  const n=nameOf(i),group=i?.display_group;
  const cold=days=>({days,note:'Ngăn mát ≤4°C, thực phẩm mới mua và bảo quản lạnh liên tục. Ưu tiên hạn trên nhãn; chỉnh ngắn hơn nếu đã mua từ trước.'});
  if(/(đông lạnh|sấy|khô|đóng hộp|cô đặc|nước ép)/u.test(n))return {days:null,note:'Theo hạn trên bao bì và hướng dẫn sau mở nắp; chưa đủ thông tin để tự đặt hạn.'};
  if(/^(tiêu xay|bột tiêu|bột ớt|bột nghệ|ngũ vị hương|bột quế)$/u.test(n))return {days:180,note:'Gia vị bột khô, đậy kín, nơi khô mát: mốc kiểm tra chất lượng 6 tháng, không phải bảo đảm an toàn.'};
  if(isSeasoning(i)&&!['MEAT','SEAFOOD'].includes(group)) {
    if(/^(hành lá|tỏi|hành tím|gừng|ớt)( |$)/u.test(n))return {...cold(2),note:'Gia vị tươi: nhắc kiểm tra sớm sau 2 ngày; không áp dụng hạn 6 tháng của gia vị khô.'};
    return {days:null,note:'Gia vị / nước chấm: dùng hạn và điều kiện bảo quản trên nhãn, không áp dụng chung 6 tháng.'};
  }
  if(/(đã nấu|chín|thức ăn thừa)/u.test(n))return cold(3);
  if(group==='SEAFOOD'||group==='MEAT'&&/(gà|vịt|ngan|băm|xay|gan|lòng|nội tạng)/u.test(n))return cold(1);
  if(group==='MEAT')return cold(3);
  if(group==='FRUIT') {
    if(/^(cam|bưởi|quýt|chanh)( |$)/u.test(n)&&!/(cắt|bóc|gọt|múi)/u.test(n))return {...cold(14),note:'Cam / bưởi / quýt / chanh nguyên quả, ngăn mát: khoảng 2 tuần. Đã bóc hoặc cắt cần rút ngắn.'};
    return {...cold(2),note:'Nhắc kiểm tra trái cây sau 2 ngày, không có nghĩa mọi loại trái cây sẽ hỏng sau 2 ngày. Không tự xóa tồn kho.'};
  }
  if(group==='VEGETABLE')return {...cold(2),note:'Mốc nhắc kiểm tra sớm cho rau sau 2 ngày; từng loại có thời gian khác nhau.'};
  return {days:null,note:'Theo hạn trên nhãn. Chưa đủ thông tin để tự đặt hạn cho nguyên liệu này.'};
}
