const pool = require("../../config/database");
const cents = (value) => Math.round(Number(value) * 100);
const normalize = (value) => String(value).trim().toLocaleLowerCase("vi");
const getUnits = async (client = pool) => (await client.query(
  'SELECT code,name,conversion_group AS "conversionGroup",base_factor AS "baseFactor",aliases FROM units ORDER BY conversion_group,base_factor,code')).rows;
const unitInfo = (unit, units) => {
  const code = normalize(unit);
  const match = units.find((item) => item.code === code || item.aliases.includes(code));
  return match ? { code: match.code, group: match.conversionGroup, factor: match.baseFactor } : { code, group: `custom:${code}`, factor: 1 };
};
const planConsumption = (ingredients, stock, units, servings = 1) => {
  const consumed = [], missing = [];
  const ordered = [...stock].filter((item) => item.usable !== false && Number(item.quantity) > 0)
    .sort((a,b) => (a.expiresAt || "9999-12-31").localeCompare(b.expiresAt || "9999-12-31") || a.id-b.id);
  for (const ingredient of ingredients) {
    const ingredientId = ingredient.ingredientId ?? ingredient.id;
    if(ingredient.quantity==null){missing.push({ingredientId,name:ingredient.name,requiredQuantity:null,availableQuantity:null,missingQuantity:null,unit:ingredient.unit,reason:'UNSPECIFIED',measureText:ingredient.measureText||'Nguồn chưa ghi định lượng chính xác'});continue;}
    const info = unitInfo(ingredient.unit, units);
    let remaining = cents(ingredient.quantity)*servings*info.factor;
    let comparableBase = 0;
    for (const batch of ordered.filter((item) => (item.ingredientId ?? item.ingredient_id) === ingredientId)) {
      const other = unitInfo(batch.unit, units);
      if (other.group !== info.group) continue;
      comparableBase += cents(batch.quantity)*other.factor;
      const used = Math.min(cents(batch.quantity), Math.floor(remaining/other.factor));
      if (used) consumed.push({ ...batch, used: used/100 });
      remaining -= used*other.factor;
    }
    if (remaining) missing.push({ ingredientId, name: ingredient.name, requiredQuantity: ingredient.quantity*servings,
      availableQuantity: comparableBase/info.factor/100, missingQuantity: Math.max(0, cents(ingredient.quantity)*servings-comparableBase/info.factor)/100,
      unit: ingredient.unit, reason: comparableBase >= cents(ingredient.quantity)*servings*info.factor ? "PRECISION" : "INSUFFICIENT" });
  }
  return { consumed, missing, canCook: ingredients.length>0 && missing.length===0 };
};
module.exports = { cents, normalize, getUnits, unitInfo, planConsumption };
