// Explicit opt-in production smoke; disposable account, public/synthetic images only.
// The launcher supplies test image bytes; no credentials are embedded in this file.
const RECEIPT_BASE64 = "";
const FOOD_BASE64 = "";
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const requireApp = require('node:module').createRequire(require('node:path').join(process.cwd(), 'package.json'));
const pool = requireApp('./src/config/database');
const base = 'https://api.hminhtri.cloud';
let userId, token;
const summary = {};
async function request(path, { method = 'GET', body, image, key } = {}) {
  const headers = {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(key ? { 'Idempotency-Key': key } : {}),
  };
  let data;
  if (image) { data = new FormData(); data.append('image', new Blob([image], { type: 'image/png' }), 'test.png'); }
  else if (body) { data = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  const response = await fetch(base + path, { method, headers, body: data, signal: AbortSignal.timeout(45000) });
  const json = await response.json();
  if (!response.ok) throw new Error(`Live smoke ${path}: HTTP ${response.status}, ${json.message || 'request failed'}`);
  return { status: response.status, body: json };
}
async function main() {
  assert.ok(RECEIPT_BASE64 && FOOD_BASE64, 'Supply synthetic/public test images explicitly');
  const email = `live-ai-${randomUUID()}@example.com`, password = randomUUID();
  try {
    await request('/api/auth/register', { method: 'POST', body: { email, password, fullName: 'Live AI smoke test' } });
    // Resolve our own fixture ID even if the following login fails, for cleanup.
    userId = (await pool.query('SELECT id FROM users WHERE email=$1', [email])).rows[0]?.id;
    const login = await request('/api/auth/login', { method: 'POST', body: { identifier: email, password } });
    token = login.body.accessToken;
    assert.ok(token && userId);
    const date = '2099-01-01';
    const day = await request('/api/meal-plans/day?date=' + date);
    const preview = await request('/api/meal-plans/preview', { method: 'POST', body: { date, meal: 'LUNCH', plans: [], cuisine: 'VIETNAMESE' } });
    assert.ok(preview.body.recipes.length);
    const saved = await request('/api/meal-plans/day', {
      method: 'PUT', body: { date, revision: day.body.revision, plans: [{ recipeId: preview.body.recipes[0].id, meal: 'LUNCH', servings: 1 }] },
    });
    assert.equal(saved.body.plans.length, 1);
    summary.dayPlans = 'GET/preview/PUT via public domain passed';

    const photo = await request('/api/ai/recognize-ingredients', { method: 'POST', image: Buffer.from(FOOD_BASE64, 'base64') });
    assert.equal(photo.body.recognition.requiresConfirmation, true);
    assert.ok(photo.body.recognition.items.some(item => item.ingredientName === 'Cà chua'), 'Real provider must recognize the public tomato photo');
    summary.photo = photo.body.recognition.items.map(item => ({ name: item.ingredientName || item.detectedName, confidence: item.confidence, quantity: item.quantity }));

    const receipt = await request('/api/ai/scan-receipt', { method: 'POST', image: Buffer.from(RECEIPT_BASE64, 'base64') });
    assert.equal(receipt.body.recognition.requiresConfirmation, true);
    const tomato = receipt.body.recognition.items.find(item => item.ingredientName === 'Cà chua');
    assert.ok(tomato, 'OCR should match the synthetic receipt tomato line');
    assert.equal(tomato.quantity, 0.5); assert.equal(tomato.unit.toLowerCase(), 'kg');
    assert.ok(receipt.body.recognition.items.every(item => item.quantity !== 15000 && item.quantity !== 25000), 'Prices are not quantities');
    summary.receipt = receipt.body.recognition.items.map(item => ({ name: item.ingredientName || item.detectedName, quantity: item.quantity, unit: item.unit }));
    const untouched = await request('/api/fridge');
    assert.equal(untouched.body.ingredients.length, 0, 'AI calls must not auto-write stock');
    const command = { items: [{ ingredientId: tomato.ingredientId, quantity: 0.5, unit: 'kg', expiresAt: '2099-01-02' }] };
    const key = randomUUID();
    const added = await request('/api/ai/import', { method: 'POST', body: command, key });
    const retry = await request('/api/ai/import', { method: 'POST', body: command, key });
    assert.equal(added.body.ingredients[0].id, retry.body.ingredients[0].id);
    assert.equal((await request('/api/fridge')).body.ingredients.length, 1);
    summary.confirmation = 'No automatic write; explicit import and idempotent retry passed';

    const chat = await request('/api/ai/chat', {
      method: 'POST', body: { message: 'Tủ lạnh của tôi hiện có nguyên liệu gì? Gợi ý một món đơn giản, không tự thay đổi dữ liệu.', history: [] },
    });
    assert.equal(chat.body.chat.advisoryOnly, true);
    assert.ok(chat.body.chat.reply && /cà chua/i.test(chat.body.chat.reply), 'Chat should refer to our own tomato stock');
    assert.equal((await request('/api/fridge')).body.ingredients.length, 1);
    summary.chat = { advisoryOnly: true, reply: chat.body.chat.reply };
    summary.providerUsage = (await pool.query('SELECT operation,status,input_tokens,output_tokens FROM ai_usage_events WHERE user_id=$1 ORDER BY id', [userId])).rows;
    assert.equal(summary.providerUsage.length, 3);
    assert.ok(summary.providerUsage.every(row => row.status === 'SUCCESS'));
    console.log('LIVE_AI_VERIFICATION', JSON.stringify(summary));
  } finally {
    if (userId) {
      await pool.query('DELETE FROM user_ingredients WHERE user_id=$1', [userId]);
      await pool.query('DELETE FROM meal_plans WHERE user_id=$1', [userId]);
      await pool.query('DELETE FROM users WHERE id=$1', [userId]);
      console.log('Disposable live-test account and stock removed; anonymized usage metrics retained');
    }
    await pool.end();
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
