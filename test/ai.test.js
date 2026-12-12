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
});
