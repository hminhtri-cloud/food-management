// Read-only comparison: every Retrofit HTTP annotation must exist in OpenAPI.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const source = process.argv[2];
if (!source) throw new Error('Usage: node scripts/check-android-contract.cjs <path-to-ApiService.java>');
const specs = [require('../src/docs/openapi/swagger'), require('../src/docs/openapi/adminSwagger')];
const normalize = value => value.replace(/\{[^}]+\}/g, '{}');
const known = new Set(specs.flatMap(spec => Object.entries(spec.paths).flatMap(([path, methods]) =>
  Object.keys(methods).map(method => `${method.toUpperCase()} ${normalize(path)}`))));
const java = fs.readFileSync(source, 'utf8');
const endpoints = [...java.matchAll(/@(GET|POST|PUT|PATCH|DELETE)\("([^"]+)"\)/g)].map(match => [match[1], match[2]]);
for (const match of java.matchAll(/@HTTP\(method="([^"]+)",path="([^"]+)"/g)) endpoints.push([match[1], match[2]]);
const missing = [];
let checked = 0;
for (const [method, route] of endpoints) {
  const paths = route.includes('{resource}')
    ? ['ingredients', 'ingredient-categories', 'regions'].map(resource => route.replace('{resource}', resource))
    : [route];
  for (const path of paths) {
    const key = `${method} ${normalize('/' + path)}`;
    if (!known.has(key)) missing.push(`${method} /${path}`);
    checked++;
  }
}
assert.ok(checked > 50, 'Must check the actual full Android API interface');
assert.deepEqual(missing, [], 'Retrofit endpoints absent from backend OpenAPI');
console.log(`PASS: ${endpoints.length} Retrofit declarations, ${checked} concrete method/path contracts matched`);
