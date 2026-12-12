const sharp = require('sharp');
const { pool, fail } = require('../../shared/domain/foodWorkflow');

const model = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const key = () => process.env.GEMINI_API_KEY;
const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();

const schema = {
  type: 'OBJECT',
  properties: {
    items: {
      type: 'ARRAY',
      maxItems: 20,
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
          quantity: { type: 'NUMBER', nullable: true },
          unit: { type: 'STRING', nullable: true },
          quantityNote: { type: 'STRING', nullable: true },
        },
        required: ['name', 'confidence'],
      },
    },
  },
  required: ['items'],
};

const parseModelJson = value => {
  const text = String(value || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try { return JSON.parse(text); } catch { fail(502, 'AI trả về dữ liệu không hợp lệ'); }
};

const catalog = async () => (await pool.query(
  `SELECT i.id, i.name, c.name AS category_name
   FROM ingredients i LEFT JOIN ingredient_categories c ON c.id=i.category_id
   ORDER BY i.name`
)).rows;

const matchCatalog = (name, rows) => {
  const value = normalize(name);
  if (!value) return null;
  return rows.find(row => normalize(row.name) === value)
    || rows.find(row => normalize(row.name).includes(value) || value.includes(normalize(row.name)))
    || null;
};

const recognize = async req => {
  if (!key()) fail(503, 'AI chưa được cấu hình. Cần GEMINI_API_KEY ở backend.');
  if (!req.file) fail(400, 'Cần file image dạng JPEG, PNG hoặc WebP');

  let image;
  try {
    image = await sharp(req.file.buffer, { limitInputPixels: 16000000, animated: false })
      .rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 82 }).toBuffer();
  } catch { fail(400, 'Nội dung ảnh không hợp lệ hoặc ảnh quá lớn'); }

  const rows = await catalog();
  const catalogText = rows.map(row => `${row.name}${row.category_name ? ` (${row.category_name})` : ''}`).join(', ');
  const prompt = `Bạn nhận diện nguyên liệu thực phẩm trong ảnh cho ứng dụng quản lý tủ lạnh.
Chỉ trả JSON theo schema. Không nhận diện đồ dùng, bao bì không đọc được, món đã nấu hoặc gia vị không nhìn thấy rõ.
name là tên nguyên liệu tiếng Việt ngắn gọn. confidence từ 0 đến 1.
quantity và unit chỉ điền khi ảnh thể hiện rõ số lượng; nếu không chắc chắn phải để null.
quantityNote ghi lại chữ/ước lượng nhìn thấy, không tự bịa số.
Danh mục nguyên liệu chuẩn hiện có để ưu tiên khớp tên: ${catalogText}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  let response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model())}:generateContent?key=${encodeURIComponent(key())}`, {
      method: 'POST', signal: controller.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: image.toString('base64') } }] }],
        generationConfig: { temperature: 0.1, responseMimeType: 'application/json', responseSchema: schema, maxOutputTokens: 2048 },
      }),
    });
  } catch (error) {
    if (error.name === 'AbortError') fail(504, 'AI phản hồi quá thời gian');
    fail(503, 'Không kết nối được dịch vụ AI');
  } finally { clearTimeout(timeout); }
  if (!response.ok) {
    const details = await response.text().catch(() => '');
    console.error('Gemini request failed', { status: response.status, model: model(), details: details.slice(0, 500) });
    fail(response.status === 429 ? 429 : 503, response.status === 429 ? 'AI đang quá tải, thử lại sau' : 'Dịch vụ AI không sẵn sàng');
  }
  const payload = await response.json();
  const text = payload.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
  const parsed = parseModelJson(text);
  if (!Array.isArray(parsed.items)) fail(502, 'AI trả về danh sách nguyên liệu không hợp lệ');
  const items = parsed.items.slice(0, 20).map(item => {
    const matched = matchCatalog(item.name, rows);
    const confidence = Math.max(0, Math.min(1, Number(item.confidence) || 0));
    return {
      detectedName: String(item.name || '').trim().slice(0, 100), confidence,
      ingredientId: matched?.id || null, ingredientName: matched?.name || null,
      categoryName: matched?.category_name || null,
      quantity: Number.isFinite(item.quantity) && item.quantity > 0 ? Number(Number(item.quantity).toFixed(2)) : null,
      unit: typeof item.unit === 'string' && item.unit.trim() ? item.unit.trim().slice(0, 30) : null,
      quantityNote: typeof item.quantityNote === 'string' ? item.quantityNote.trim().slice(0, 200) : null,
    };
  }).filter(item => item.detectedName);
  return { model: model(), items, requiresConfirmation: true };
};

module.exports = { recognize, parseModelJson, normalize, matchCatalog };
