const { createHash } = require('node:crypto');
const { body, id, quantity, text, date, fail, transaction, lockUser } = require('../../shared/domain/foodWorkflow');

// This is a normal user-confirmed write. It does not require or trust an AI response.
async function importIngredients(req) {
  const input = body(req.body);
  const key = req.get('Idempotency-Key');
  if (typeof key !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key))
    fail(400, 'Cần Idempotency-Key dạng UUID');
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 50)
    fail(400, 'Cần từ 1 đến 50 nguyên liệu đã xác nhận');
  const items = input.items.map(value => {
    const item = body(value);
    return {
      ingredientId: id(item.ingredientId, 'ingredientId'),
      quantity: quantity(item.quantity),
      unit: item.unit==null||item.unit===''?null:text(item.unit, 'unit', 30),
      expiresAt: item.expiresAt == null ? null : date(item.expiresAt),
    };
  });
  const fingerprint = createHash('sha256').update(JSON.stringify(items)).digest('hex');
  return transaction(async client => {
    await lockUser(client, req.user.userId);
    const previous = (await client.query('SELECT fingerprint, result FROM ai_imports WHERE user_id=$1 AND request_key=$2',
      [req.user.userId, key])).rows[0];
    if (previous) {
      if (previous.fingerprint !== fingerprint) fail(409, 'Idempotency-Key đã dùng cho nội dung khác');
      return { ...previous.result, replayed: true };
    }
    const ingredients = [];
    for (const item of items) {
      if (!(await client.query('SELECT id FROM ingredients WHERE id=$1 FOR KEY SHARE', [item.ingredientId])).rows.length)
        fail(404, 'Không tìm thấy nguyên liệu chuẩn');
      const resolvedUnit=await require('../catalog/ingredientDefaults').resolveUnit(client,item.ingredientId,item.unit);
      const record = await client.query(`INSERT INTO user_ingredients(user_id,ingredient_id,quantity,unit,expires_at)
        VALUES($1,$2,$3,$4,$5) RETURNING id, ingredient_id, quantity::float8, unit, expires_at::text`,
      [req.user.userId, item.ingredientId, item.quantity, resolvedUnit, item.expiresAt]);
      ingredients.push(record.rows[0]);
    }
    const result = { message: 'Đã thêm các nguyên liệu đã xác nhận vào tủ', ingredients };
    await client.query('INSERT INTO ai_imports(user_id,request_key,fingerprint,result) VALUES($1,$2,$3,$4)',
      [req.user.userId, key, fingerprint, JSON.stringify(result)]);
    return result;
  });
}
module.exports = { importIngredients };
