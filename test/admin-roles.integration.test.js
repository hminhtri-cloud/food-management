const { before, beforeEach, after, test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
if (!/test|completion|android_ui/i.test(process.env.DB_NAME || "")) throw Error("Use a dedicated test database");
const pool = require("../src/config/database");
const adminApp = require("../admin-server");
const userApp = require("../server");
const schema = "roles_" + randomUUID().replaceAll("-", "");
pool.options.options = `-c search_path=${schema},public`;
let adminServer, userServer, adminUrl, userUrl, admin, member, locked, password, hash;
const sign = async user => {
  const version = (await pool.query("SELECT token_version FROM users WHERE id=$1", [user.id])).rows[0].token_version;
  return jwt.sign({ userId: user.id, ver: version }, process.env.JWT_ACCESS_SECRET, { expiresIn: "5m" });
};
async function api(path, { method = "GET", data, token, base = adminUrl } = {}) {
  const response = await fetch(base + path, {
    method, headers: { ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(data !== undefined ? { "Content-Type": "application/json" } : {}) },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  });
  return { status: response.status, body: await response.json() };
}
const role = async (target, value, token) => api(`/api/admin/users/${target.id}/role`, {
  method: "PATCH", data: { role: value }, token,
});
const login = async (user, base) => api("/api/auth/login", {
  method: "POST", data: { identifier: user.email, password }, base,
});
async function createUser(value, status = "ACTIVE") {
  return (await pool.query(
    "INSERT INTO users(email,password_hash,full_name,role,status) VALUES($1,$2,'Role test',$3,$4) RETURNING id,email",
    [randomUUID() + "@example.invalid", hash, value, status])).rows[0];
}
before(async () => {
  await pool.query(`CREATE SCHEMA "${schema}"`);
  await pool.query(`CREATE TABLE "${schema}".users (LIKE public.users INCLUDING ALL)`);
  await pool.query(`CREATE TABLE "${schema}".refresh_tokens (LIKE public.refresh_tokens INCLUDING ALL)`);
  password = randomUUID(); hash = await bcrypt.hash(password, 4);
  adminServer = adminApp.listen(0, "127.0.0.1");
  userServer = userApp.listen(0, "127.0.0.1");
  await Promise.all([adminServer, userServer].map(s => new Promise(resolve => s.once("listening", resolve))));
  adminUrl = `http://127.0.0.1:${adminServer.address().port}`;
  userUrl = `http://127.0.0.1:${userServer.address().port}`;
});
beforeEach(async () => {
  await pool.query(`TRUNCATE "${schema}".refresh_tokens,"${schema}".users`);
  admin = await createUser("ADMIN");
  member = await createUser("USER");
  locked = await createUser("USER", "LOCKED");
});
after(async () => {
  await Promise.all([adminServer, userServer].filter(Boolean).map(s => new Promise(resolve => s.close(resolve))));
  try { await pool.query(`DROP SCHEMA "${schema}" CASCADE`); } finally { await pool.end(); }
});
test("Role endpoint requires current ADMIN, never exposes it on the User portal", async () => {
  assert.equal((await role(member, "ADMIN")).status, 401);
  assert.equal((await role(member, "ADMIN", await sign(member))).status, 403);
  assert.equal((await api(`/api/admin/users/${member.id}/role`, {
    method: "PATCH", data: { role: "ADMIN" }, token: await sign(admin), base: userUrl,
  })).status, 404);
});
test("Promotion revokes existing access/refresh sessions and enables a fresh Admin login", async () => {
  const old = await login(member, userUrl); assert.equal(old.status, 200);
  const changed = await role(member, "ADMIN", await sign(admin));
  assert.equal(changed.status, 200); assert.equal(changed.body.user.role, "ADMIN");
  assert.ok(!JSON.stringify(changed.body).includes("password_hash"));
  assert.equal((await api("/api/auth/me", { base: userUrl, token: old.body.accessToken })).status, 401);
  assert.equal((await api("/api/auth/refresh", {
    method: "POST", data: { refreshToken: old.body.refreshToken }, base: userUrl,
  })).status, 401);
  assert.ok((await pool.query("SELECT revoked_at FROM refresh_tokens WHERE user_id=$1", [member.id])).rows.every(r => r.revoked_at));
  assert.equal((await login(member, adminUrl)).status, 200);
  assert.equal((await login(member, userUrl)).status, 403);
});
test("Sending the unchanged role is a no-op and does not invalidate sessions", async () => {
  const old = await login(member, userUrl);
  assert.equal((await role(member, "USER", await sign(admin))).status, 200);
  assert.equal((await role(member, "USER", await sign(admin))).status, 200);
  assert.equal((await pool.query("SELECT token_version FROM users WHERE id=$1", [member.id])).rows[0].token_version, 0);
  assert.equal((await api("/api/auth/me", { base: userUrl, token: old.body.accessToken })).status, 200);
});
test("Demotion invalidates Admin sessions and permits a new User login", async () => {
  assert.equal((await role(member, "ADMIN", await sign(admin))).status, 200);
  const old = await login(member, adminUrl); assert.equal(old.status, 200);
  assert.equal((await role(member, "USER", await sign(admin))).status, 200);
  assert.equal((await api("/api/admin/users", { token: old.body.accessToken })).status, 401);
  assert.equal((await login(member, adminUrl)).status, 403);
  assert.equal((await login(member, userUrl)).status, 200);
});
test("The last active administrator cannot be demoted even if a locked admin exists", async () => {
  await pool.query("UPDATE users SET role='ADMIN' WHERE id=$1", [locked.id]);
  const changed = await role(admin, "USER", await sign(admin));
  assert.equal(changed.status, 409);
  assert.match(changed.body.message, /ít nhất một/);
  assert.equal((await pool.query("SELECT role,token_version FROM users WHERE id=$1", [admin.id])).rows[0].token_version, 0);
  assert.equal((await api("/api/admin/users", { token: await sign(admin) })).status, 200);
});
test("Self-demotion works when another active administrator remains", async () => {
  assert.equal((await role(member, "ADMIN", await sign(admin))).status, 200);
  const oldToken = await sign(admin);
  assert.equal((await role(admin, "USER", oldToken)).status, 200);
  assert.equal((await api("/api/admin/users", { token: oldToken })).status, 401);
  assert.equal((await api("/api/admin/users", { token: await sign(member) })).status, 200);
});
test("Invalid body/role/id and non-active users cannot be used to grant privileges", async () => {
  const token = await sign(admin);
  for (const data of [{}, { role: "OWNER" }, { role: null }, [], null]) {
    assert.equal((await api(`/api/admin/users/${member.id}/role`, { method: "PATCH", data, token })).status, 400);
  }
  assert.equal((await role(locked, "ADMIN", token)).status, 409);
  const deleted = await createUser("USER", "DELETED");
  assert.equal((await role(deleted, "ADMIN", token)).status, 409);
  assert.equal((await role({ id: 2147483647 }, "ADMIN", token)).status, 404);
  assert.equal((await role({ id: "bad" }, "ADMIN", token)).status, 400);
});
test("Concurrent self-demotions keep exactly one active administrator", async () => {
  assert.equal((await role(member, "ADMIN", await sign(admin))).status, 200);
  const results = await Promise.all([
    role(admin, "USER", await sign(admin)), role(member, "USER", await sign(member)),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM users WHERE role='ADMIN' AND status='ACTIVE'")).rows[0].n, 1);
});
test("An administrator demoted while waiting cannot act on another account", async () => {
  assert.equal((await role(member, "ADMIN", await sign(admin))).status, 200);
  const results = await Promise.all([
    role(member, "USER", await sign(admin)), role(admin, "USER", await sign(member)),
  ]);
  const statuses = results.map(r => r.status);
  assert.equal(statuses.filter(s => s === 200).length, 1);
  assert.ok(statuses.some(s => s === 401 || s === 403));
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM users WHERE role='ADMIN' AND status='ACTIVE'")).rows[0].n, 1);
});
