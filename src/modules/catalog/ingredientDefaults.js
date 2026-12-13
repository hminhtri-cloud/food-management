const {fail,text}=require('../../shared/http/requestHelpers');
async function resolveUnit(client,ingredientId,value){
  const ingredient=(await client.query('SELECT default_unit FROM ingredients WHERE id=$1',[ingredientId])).rows[0];
  if(!ingredient)fail(404,'Không tìm thấy nguyên liệu');
  const explicit=value==null||typeof value==='string'&&!value.trim()?null:value;
  return text(explicit??ingredient.default_unit??'g','unit',30);
}
async function pantryEnabled(client,userId){
  const preference=(await client.query('SELECT pantry_enabled FROM user_preferences WHERE user_id=$1',[userId])).rows[0];
  return preference?.pantry_enabled!==false;
}
module.exports={resolveUnit,pantryEnabled};
