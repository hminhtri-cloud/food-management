const types=[
  ['SAVORY','Món mặn'],['SOUP','Canh / súp'],['VEGETABLE','Rau / món xào rau'],
  ['SALAD','Gỏi / salad'],['STAPLE','Cơm / bún / mì'],['SNACK','Ăn nhẹ / khai vị'],
  ['DESSERT','Tráng miệng'],['DRINK','Đồ uống'],['OTHER','Món khác'],
].map(([code,name])=>({code,name}));
const validate=value=>{if(typeof value!=='string'||!types.some(item=>item.code===value))throw Object.assign(new Error('dishType không hợp lệ'),{status:400});return value;};
const infer=name=>{
  const value=String(name).toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/đ/g,'d');
  if(/^(canh|sup|soup)\b|\bsoup\b/.test(value))return 'SOUP';
  if(/^(che|kem|trai cay|hoa qua|thach|pudding|fruit salad)\b/.test(value))return 'DESSERT';
  if(/^(nuoc ep|sinh to|tra |ca phe|juice|smoothie)/.test(value))return 'DRINK';
  if(/^(nem|cha gio|goi cuon|snack)\b/.test(value))return 'SNACK';
  if(/^(goi|nom|salad)\b|\bsalad\b/.test(value))return 'SALAD';
  if(/^(com|bun|mi|mien|pho|chao|xoi|banh mi|pasta|noodle|rice)\b/.test(value))return 'STAPLE';
  if(/^(rau|cai|bong cai|su su|dau que|ca rot|broccoli|spinach)\b/.test(value))return 'VEGETABLE';
  if(/\b(kho|chien|ran|nuong|rim|rang|sot|hap|om|braised|grilled|fried|stew)\b/.test(value))return 'SAVORY';
  return 'OTHER';
};
module.exports={types,validate,infer};
