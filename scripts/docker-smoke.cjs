const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const project = `food-smoke-${randomUUID().slice(0, 8)}`;
const compose = ['compose', '-f', 'compose.test.yaml', '-p', project];
const run = (args, capture = false) => {
  const result = spawnSync('docker', [...compose, ...args], { stdio: capture ? 'pipe' : 'inherit', encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`Docker ${args[0]} failed (${result.status}): ${capture ? result.stderr : 'see output'}`);
  return result.stdout?.trim();
};
async function main() {
  try {
    run(['up', '-d', '--wait', 'postgres']);
    run(['run', '--rm', 'migrate']);
    run(['run', '--rm', 'migrate', 'node', 'scripts/database.js', 'seed']);
    run(['up', '-d', '--wait', 'user', 'admin']);
    const user = `http://${run(['port', 'user', '3000'], true)}`;
    const admin = `http://${run(['port', 'admin', '3010'], true)}`;
    const request = async (url, method = 'GET', body, token) => {
      const response = await fetch(url, { method, headers: {
        ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}),
      }, ...(body ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    };
    const health = await request(user + '/api/health');
    assert.equal(health.body.portal, 'user');
    assert.ok(health.body.capabilities.includes('ai-receipts-v1'));
    assert.equal((await request(admin + '/api/health')).body.portal, 'admin');
    const email = `container-${randomUUID()}@example.com`, password = randomUUID();
    assert.equal((await request(user + '/api/auth/register', 'POST', { email, password, fullName: 'Container test' })).status, 201);
    const login = await request(user + '/api/auth/login', 'POST', { identifier: email, password });
    assert.equal(login.status, 200);
    const token = login.body.accessToken;
    assert.ok(token);
    const day = await request(user + '/api/meal-plans/day?date=2099-01-01', 'GET', null, token);
    assert.equal(day.status, 200); assert.ok(day.body.revision); assert.deepEqual(day.body.plans, []);
    const preview = await request(user + '/api/meal-plans/preview', 'POST', { date: '2099-01-01', meal: 'LUNCH', plans: [], cuisine: 'VIETNAMESE' }, token);
    assert.equal(preview.status, 200); assert.ok(preview.body.recipes.length > 0);
    assert.equal((await request(user + '/api/ai/chat', 'POST', { message: 'Nấu gì?' }, token)).status, 503);
    const spec = await (await fetch(user + '/swagger-ui-init.js')).text();
    for (const path of ['/api/ai/chat', '/api/ai/scan-receipt', '/api/meal-plans/day']) assert.ok(spec.includes(path));
    run(['exec', '-T', 'user', 'node', '-e',
      "const assert=require('node:assert/strict');assert.equal(process.getuid(),1000);assert.equal(require('node:fs').existsSync('/app/.env'),false);require('bcrypt').hashSync('native-test',4);require('sharp');console.log('Non-root, no baked .env, bcrypt/sharp native modules OK')"]);
    console.log('PASS: AMD64 container user/admin + PostgreSQL, migration/seed, login, day-plan/preview, AI missing-key and Swagger');
  } finally {
    run(['down', '-v', '--remove-orphans']); // Only the UUID-named test project, never production.
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
