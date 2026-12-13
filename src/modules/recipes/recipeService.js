const pool = require("../../config/database");
const { getUnits, unitInfo, planConsumption } = require("../../shared/domain/quantityService");

const normalize = (value) => String(value).trim().toLocaleLowerCase("vi");

const positiveId = require('../../shared/domain/positiveId');

const parseFilters = (query) => {
  const page = query.page === undefined ? 1 : positiveId(query.page);
  const limit = query.limit === undefined ? 20 : positiveId(query.limit);
  if (!page || !limit || limit > 100) {
    throw Object.assign(new Error("page phải là số dương; limit từ 1 đến 100"), { status: 400 });
  }
  if (query.search !== undefined && typeof query.search !== "string") {
    throw Object.assign(new Error("search phải là chuỗi"), { status: 400 });
  }
  let regionIds;
  if (query.regionIds !== undefined) {
    if (typeof query.regionIds !== "string") {
      throw Object.assign(new Error("regionIds phải là all hoặc các ID cách nhau bằng dấu phẩy"), { status: 400 });
    }
    regionIds = query.regionIds === "all" ? [] : query.regionIds.split(",").map(positiveId);
    if (regionIds.some((id) => id === null)) {
      throw Object.assign(new Error("regionIds không hợp lệ"), { status: 400 });
    }
  }
  const servings = query.servings === undefined ? 1 : positiveId(query.servings);
  if (!servings || servings>100) throw Object.assign(new Error("servings phải từ 1 đến 100"), {status:400});
  if (query.canCook !== undefined && !["true","false"].includes(query.canCook)) throw Object.assign(new Error("canCook phải là true/false"), {status:400});
  const dishType=query.dishType===undefined?undefined:require('../catalog/dishTypes').validate(query.dishType);
  const cuisine=query.cuisine===undefined||query.cuisine==='ALL'?undefined:require('../catalog/cuisines').validate(query.cuisine);
  if(query.sort!==undefined&&!['name','frequent','match'].includes(query.sort))throw Object.assign(new Error('Cách sắp xếp không hợp lệ'),{status:400});
  return { page, limit, search: query.search || "", regionIds, dishType, cuisine, servings,sort:query.sort, canCook: query.canCook === undefined ? undefined : query.canCook === "true" };
};

const paginate = (items, { page, limit }) => ({
  recipes: items.slice((page - 1) * limit, page * limit),
  pagination: { page, limit, total: items.length, totalPages: Math.ceil(items.length / limit) },
});

const getContext = async (userId) => {
  const [stock, preferences, units] = await Promise.all([
    pool.query(
      `SELECT id,ingredient_id, quantity::float8 AS quantity, unit,expires_at::text AS "expiresAt",
              expires_at IS NOT NULL AND expires_at <= CURRENT_DATE + 3 AS expiring_soon
       FROM user_ingredients
       WHERE user_id = $1 AND quantity > 0
         AND (expires_at IS NULL OR expires_at >= CURRENT_DATE)`, [userId]),
    pool.query("SELECT * FROM user_preferences WHERE user_id = $1", [userId]),
    getUnits(),
  ]);
  return { stock: stock.rows, preferences: preferences.rows[0] || {}, units };
};

// So khớp theo loại nguyên liệu; không tự quy đổi giữa các đơn vị.
const matchRecipe = (recipe, ingredients, stock, preferences = {}, units = [], servings = 1) => {
  const avoided = [...(preferences.excluded_ingredients || []), ...(preferences.allergies || [])]
    .filter((value) => typeof value === "string").map(normalize);
  const matched = ingredients.map((ingredient) => {
    const assumedPantry=ingredient.isPantryStaple===true&&preferences.pantry_enabled!==false;
    const batches = stock.filter((item) => item.ingredient_id === ingredient.id);
    const info = unitInfo(ingredient.unit,units);
    const comparable = batches.filter((item) => unitInfo(item.unit,units).group === info.group);
    const availableQuantity = comparable.reduce((total,item) => total + Number(item.quantity)*unitInfo(item.unit,units).factor/info.factor,0);
    return {
      ...ingredient,
      available: assumedPantry||batches.length > 0,
      assumedPantry,
      availableQuantity,
       quantitySufficient: assumedPantry?true:ingredient.quantity==null?null:batches.length === 0 ? false
         : comparable.length === 0 ? null : availableQuantity >= ingredient.quantity*servings,
      expiringSoon: batches.some((item) => item.expiring_soon),
      avoided: avoided.includes(normalize(ingredient.name)) ||
        (ingredient.categoryName !== null && avoided.includes(normalize(ingredient.categoryName))),
    };
  });
  const missingIngredients = matched.filter((item) => !item.available);
  const expiringIngredientCount = matched.filter((item) => item.expiringSoon).length;
  const plan = planConsumption(ingredients.filter(i=>!(i.isPantryStaple&&preferences.pantry_enabled!==false)),stock,units,servings);
  if(ingredients.length&&ingredients.every(i=>i.isPantryStaple&&preferences.pantry_enabled!==false))plan.canCook=true;
  if(recipe.quantityNotes){plan.canCook=false;plan.missing.push({ingredientId:null,name:'Ghi chú định lượng theo nguồn',reason:'UNSPECIFIED',measureText:recipe.quantityNotes,missingQuantity:null});}
  return {
    ...recipe,
    servings, canCook: plan.canCook, quantityCheckStatus: plan.canCook ? "SUFFICIENT" : plan.missing.some(item=>item.reason==='UNSPECIFIED')?'UNSPECIFIED':plan.missing.some((item) => item.reason === "PRECISION") ? "PRECISION" : "INSUFFICIENT",
    missingQuantities: plan.missing,
    matchPercentage: matched.length ? Math.round((matched.length - missingIngredients.length) / matched.length * 100) : 0,
    missingIngredientCount: missingIngredients.length,
    missingIngredients,
    expiringIngredientCount,
    shouldCookSoon: expiringIngredientCount > 0,
    matchesPreferences: !matched.some((item) => item.avoided),
    ingredients: matched,
  };
};

const loadRecipes = async (userId, filters = {}) => {
  const result = await pool.query(
    `SELECT r.id, r.name, r.image_url AS "imageUrl", r.source_url AS "sourceUrl",
            r.region_id AS "regionId", rg.name AS "regionName",r.dish_type AS "dishType",r.cuisine,r.quantity_notes AS "quantityNotes",
             EXISTS(SELECT 1 FROM favorites f WHERE f.recipe_id = r.id AND f.user_id = $1) AS "isFavorite",
             (SELECT ROUND(AVG(rv.rating),2)::float8 FROM recipe_reviews rv WHERE rv.recipe_id=r.id AND rv.visible) AS "averageRating",
              (SELECT COUNT(*)::int FROM recipe_reviews rv WHERE rv.recipe_id=r.id AND rv.visible) AS "reviewCount",
              (SELECT COUNT(*)::int FROM cooking_sessions cs WHERE cs.recipe_id=r.id AND cs.user_id=$1) AS "cookedCount"
     FROM recipes r JOIN regions rg ON rg.id = r.region_id
     WHERE ($2::int IS NULL OR r.id = $2)
       AND ($3::text = '' OR r.name ILIKE '%' || $3 || '%')
       AND (cardinality($4::int[]) = 0 OR r.region_id = ANY($4::int[]))
       AND ($5::boolean = FALSE OR EXISTS(
         SELECT 1 FROM favorites f WHERE f.recipe_id = r.id AND f.user_id = $1))
         AND ($6::text IS NULL OR r.dish_type=$6)
         AND ($7::text IS NULL OR r.cuisine=$7)
      ORDER BY r.name, r.id`,
      [userId, filters.id || null, filters.search || "", filters.regionIds || [], !!filters.favoritesOnly,filters.dishType||null,filters.cuisine||null]);
  if (!result.rows.length) return [];
  const [ingredients, context] = await Promise.all([
    pool.query(
      `SELECT ri.recipe_id, i.id, i.name,i.is_pantry_staple AS "isPantryStaple",i.selection_tip AS "selectionTip", c.name AS "categoryName",
              ri.quantity::float8 AS quantity, ri.unit,ri.measure_text AS "measureText"
       FROM recipe_ingredients ri JOIN ingredients i ON i.id = ri.ingredient_id
       LEFT JOIN ingredient_categories c ON c.id = i.category_id
       WHERE ri.recipe_id = ANY($1::int[]) ORDER BY i.name`, [result.rows.map((r) => r.id)]),
    getContext(userId),
  ]);
  const recipes=result.rows.map((recipe) => matchRecipe(recipe,
    ingredients.rows.filter((item) => item.recipe_id === recipe.id).map(({ recipe_id, ...item }) => item),
     context.stock, context.preferences,context.units,filters.servings || 1))
    .filter((recipe) => filters.canCook === undefined || recipe.canCook === filters.canCook);
  if(filters.sort==='frequent')recipes.sort((a,b)=>b.cookedCount-a.cookedCount||a.name.localeCompare(b.name,'vi')||a.id-b.id);
  return recipes;
};

module.exports = { positiveId, parseFilters, paginate, getContext, matchRecipe, loadRecipes };
