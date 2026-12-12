const sharp = require('sharp');
const { fail } = require('../../shared/domain/foodWorkflow');

const model = () => process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const configured = () => Boolean(process.env.GEMINI_API_KEY);
const parseModelJson = value => {
  const text = String(value || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  try { return JSON.parse(text); } catch { fail(502, 'AI trả về dữ liệu không hợp lệ'); }
};

async function imagePart(file) {
  if (!file) fail(400, 'Cần file image dạng JPEG, PNG hoặc WebP');
  try {
    const image = await sharp(file.buffer, { limitInputPixels: 16000000, animated: false })
      .rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 88 }).toBuffer();
    return { inline_data: { mime_type: 'image/jpeg', data: image.toString('base64') } };
  } catch { fail(400, 'Nội dung ảnh không hợp lệ hoặc ảnh quá lớn'); }
}

async function generate({ system, parts, schema, maxOutputTokens = 2048, userId, operation = 'IMAGE_ANALYSIS' }) {
  if (!configured()) fail(503, 'AI chưa được cấu hình. Cần GEMINI_API_KEY ở backend.');
  const controller = new AbortController();
  // Covers receiving/parsing the body too, not only the initial response headers.
  const timeout = setTimeout(() => controller.abort(), 30000);
  let status = 'ERROR', inputTokens = 0, outputTokens = 0;
  const tokens = value => Number.isInteger(value) && value >= 0 && value <= 2147483647 ? value : 0;
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model())}:generateContent`, {
      method: 'POST', signal: controller.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: {
          temperature: 0.1, maxOutputTokens,
          ...(schema ? { responseMimeType: 'application/json', responseSchema: schema } : {}),
        },
      }),
    });
    if (!response.ok) {
      // Do not log provider bodies: they may echo private prompts or credentials.
      console.error('Gemini request failed', { status: response.status, model: model() });
      fail(response.status === 429 ? 429 : 503,
        response.status === 429 ? 'AI đang quá tải, thử lại sau' : 'Dịch vụ AI không sẵn sàng');
    }
    let payload;
    try { payload = await response.json(); }
    catch (error) { if (controller.signal.aborted) throw error; fail(502, 'AI trả về dữ liệu không hợp lệ'); }
    if (!payload || typeof payload !== 'object') fail(502, 'AI trả về dữ liệu không hợp lệ');
    inputTokens = tokens(payload.usageMetadata?.promptTokenCount);
    outputTokens = tokens(payload.usageMetadata?.candidatesTokenCount);
    const candidate = payload.candidates?.[0];
    if (payload.promptFeedback?.blockReason || candidate?.finishReason === 'SAFETY')
      fail(422, 'AI không thể xử lý nội dung này');
    if (candidate?.finishReason === 'MAX_TOKENS') fail(502, 'Kết quả AI bị cắt ngắn; hãy gửi ít nội dung hơn');
    const text = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text || '').join('').trim();
    if (!text) fail(502, 'AI không trả về nội dung');
    const value = schema ? parseModelJson(text) : text.slice(0, 12000);
    status = 'SUCCESS';
    return { model: model(), value };
  } catch (error) {
    if (controller.signal.aborted || error.name === 'AbortError') fail(504, 'AI phản hồi quá thời gian');
    if (error.status) throw error;
    fail(503, 'Không kết nối được dịch vụ AI');
  } finally {
    clearTimeout(timeout);
    if (userId) {
      await require('../admin/analyticsService').recordAiUsage({
        userId, operation, provider: 'GEMINI', model: model().slice(0, 100), status, inputTokens, outputTokens,
      }).catch(() => console.error('Could not record AI usage metrics'));
    }
  }
}

module.exports = { model, configured, parseModelJson, imagePart, generate };
