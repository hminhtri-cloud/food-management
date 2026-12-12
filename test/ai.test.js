const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseModelJson, normalize, matchCatalog } = require('../src/modules/ai/geminiService');

test('Gemini recognition JSON is parsed without accepting markdown fences', () => {
  assert.deepEqual(parseModelJson('```json\n{"items":[]}\n```'), { items: [] });
});

test('ingredient matching is accent-insensitive and returns the catalog record', () => {
  const rows = [{ id: 7, name: 'Thịt gà', category_name: 'Thịt' }];
  assert.equal(normalize('THỊT GÀ'), 'thit ga');
  assert.equal(matchCatalog('thit ga', rows).id, 7);
  assert.equal(matchCatalog('nước ngọt', rows), null);
  assert.equal(matchCatalog('gà', rows), null, 'Do not silently choose an ambiguous substring');
});

test('Gemini deadline covers a provider that stalls while receiving the body', async t => {
  const previousFetch = global.fetch, key = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'fake-timer-test-key';
  t.mock.timers.enable({ apis: ['setTimeout'] });
  global.fetch = async (url, options) => ({
    ok: true,
    json: () => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    }),
  });
  try {
    const pending = require('../src/modules/ai/geminiClient').generate({ system: 'test', parts: [{ text: 'test' }] });
    await Promise.resolve();
    await Promise.resolve();
    t.mock.timers.tick(30001);
    await assert.rejects(pending, error => error.status === 504);
  } finally {
    global.fetch = previousFetch;
    if (key === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = key;
    t.mock.timers.reset();
  }
});
