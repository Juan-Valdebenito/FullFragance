const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");
const bcrypt = require("bcryptjs");
const otp = require("otplib");
const jwt = require("jsonwebtoken");
process.env.TOTP_ENCRYPTION_KEY = crypto.randomBytes(32).toString("hex");
process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
delete process.env.TURNSTILE_SECRET_KEY;

// Exercise the repository SQL and durable records without touching a real database.
const db = require("../src/data/pgDatabase");
const metadata = new Map();
let locks = 0;
db.query = async (sql, values) => {
  if (sql.startsWith("INSERT INTO app_metadata")) {
    if (!sql.includes("DO NOTHING") || !metadata.has(values[0])) metadata.set(values[0], values[1]);
    return { rows: [] };
  }
  if (sql.includes("FOR UPDATE")) locks += 1;
  if (sql.startsWith("SELECT value")) return { rows: metadata.has(values[0]) ? [{ value: metadata.get(values[0]) }] : [] };
  throw new Error(`Unexpected query: ${sql}`);
};
db.transaction = async action => action(db.query);
const users = require("../src/models/userRepository");
const password = "PruebaSegura123";
const passwordHash = bcrypt.hashSync(password, 12);
const customer = { id: "customer", email: "customer@example.test", role: "customer", passwordHash, sessionVersion: 0 };
const admin = { ...customer, id: "admin", email: "admin@example.test", role: "admin" };
users.findByEmail = async email => [customer, admin].find(user => user.email === email) || null;
users.findById = async id => [customer, admin].find(user => user.id === id) || null;
const auth = require("../src/controllers/authController");
const security = require("../src/services/loginSecurity");
const repository = require("../src/models/loginSecurityRepository");
const { verifyToken, signToken } = require("../src/utils/jwt");
const { requireAuth } = require("../src/middleware/authMiddleware");
const env = require("../src/config/env");

function response() {
  return { statusCode: 200, headers: {}, status(code) { this.statusCode = code; return this; },
    set(name, value) { this.headers[name] = value; return this; }, json(body) { this.body = body; return this; } };
}
async function login(email, value = "incorrecta", ip = "192.0.2.1", extras = {}) {
  const res = response();
  await auth.login({ body: { email, password: value, ...extras }, ip }, res, error => { throw error; });
  return res;
}
async function verify(pendingToken, code) {
  const res = response();
  await auth.verifyTotp({ body: { pendingToken, code }, ip: "192.0.2.2" }, res, error => { throw error; });
  return res;
}
test.beforeEach(() => metadata.clear());

test("el correo normalizado comparte contador entre IPs y sobrevive una nueva instancia del repositorio", async t => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const res = await login("  CUSTOMER@example.test ", "incorrecta", `192.0.2.${attempt}`);
    assert.equal(res.statusCode, attempt < 5 ? 401 : 429);
    if (attempt === 5) assert.equal(res.headers["Retry-After"], "60");
  }
  const key = require.resolve("../src/models/loginSecurityRepository");
  delete require.cache[key];
  const restarted = require(key);
  await restarted.withAccount(customer.email, state => assert.equal(state.password.failures, 5));
  now += 30000;
  const blocked = await login(customer.email, password);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.headers["Retry-After"], "30");
  now += 30000;
  const success = await login(customer.email, password);
  assert.equal(success.statusCode, 200);
  assert.equal(verifyToken(success.body.token).sub, customer.id);
  await repository.withAccount(customer.email, state => assert.equal(state.password.failures, 0));
  assert.ok(locks >= 7);
});

test("esperas crecen a 1, 5 y 15 minutos, sin ampliarse durante el bloqueo ni bloqueo permanente", () => {
  const counter = {};
  let now = Date.now();
  for (let i = 0; i < 5; i += 1) security.fail(counter, now);
  for (const seconds of [60, 300, 900, 900]) {
    assert.equal(security.retryAfter(counter, now), seconds);
    const deadline = counter.blockedUntil;
    security.fail(counter, now + 1000);
    assert.equal(counter.blockedUntil, deadline);
    now = deadline;
    assert.equal(security.waiting(counter, now), null);
    security.fail(counter, now);
  }
  security.fail(counter, now + 31 * 60 * 1000);
  assert.equal(counter.failures, 1);
  assert.equal(security.waiting(counter, now + 31 * 60 * 1000), null);
});

test("correos desconocidos reciben la misma secuencia y comparación bcrypt de coste 12", async t => {
  const originalCompare = bcrypt.compare;
  const costs = [];
  t.mock.method(bcrypt, "compare", async (value, hash) => { costs.push(bcrypt.getRounds(hash)); return originalCompare(value, hash); });
  for (let i = 0; i < 5; i += 1) {
    const known = await login(customer.email);
    const unknown = await login("unknown@example.test");
    assert.equal(unknown.statusCode, known.statusCode);
    assert.deepEqual(unknown.body, known.body);
    assert.equal(unknown.headers["Retry-After"], known.headers["Retry-After"]);
  }
  assert.deepEqual(costs, Array(10).fill(12));
});

test("Turnstile sin configuración se omite incluso después de tres fallos y no llama a Cloudflare", async t => {
  t.mock.method(global, "fetch", () => { throw new Error("No debe llamar a Cloudflare"); });
  for (let i = 0; i < 3; i += 1) assert.equal((await login(customer.email)).body.captchaRequired, undefined);
  assert.equal(await security.verifyCaptcha(undefined), true);
  assert.equal((await login(customer.email, password)).statusCode, 200);
});

test("Turnstile requiere token después del tercer fallo, valida acción y hostname y falla cerrado", async t => {
  env.turnstileSecretKey = "test-only-placeholder";
  try {
    for (let i = 0; i < 3; i += 1) {
      const res = await login(customer.email);
      assert.equal(res.body.captchaRequired, i === 2 ? true : undefined);
    }
    assert.equal((await login(customer.email, password)).body.captchaRequired, true);
    let calls = 0;
    t.mock.method(global, "fetch", async (url, options) => {
      calls += 1;
      assert.equal(url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.equal(options.body.get("response"), "test-token");
      return Response.json({ success: true, action: "admin-login", hostname: "localhost" });
    });
    assert.equal((await login(customer.email, password, "192.0.2.1", { captchaToken: "test-token" })).statusCode, 200);
    assert.equal(calls, 1);
    t.mock.method(global, "fetch", async () => Response.json({ success: true, action: "wrong", hostname: "localhost" }));
    assert.equal(await security.verifyCaptcha("test-token"), false);
    t.mock.method(global, "fetch", async () => Response.json({ success: true, action: "admin-login", hostname: "attacker.test" }));
    assert.equal(await security.verifyCaptcha("test-token"), false);
    t.mock.method(global, "fetch", async () => { throw new Error("timeout"); });
    assert.equal(await security.verifyCaptcha("test-token"), false);
  } finally { env.turnstileSecretKey = ""; }
});

test("el requisito CAPTCHA caduca tras treinta minutos de inactividad antes de comprobar el token", async t => {
  env.turnstileSecretKey = "test-only-placeholder";
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  t.mock.method(global, "fetch", () => { throw new Error("No debe consultar Cloudflare tras caducar el contador"); });
  try {
    for (let i = 0; i < 3; i += 1) await login(customer.email);
    now += 30 * 60 * 1000;
    assert.equal((await login(customer.email, password)).body.captchaRequired, true);
    now += 1;
    const expired = await login(customer.email);
    assert.equal(expired.statusCode, 401);
    assert.equal(expired.body.captchaRequired, undefined);
    await repository.withAccount(customer.email, state => assert.equal(state.password.failures, 1));
    const success = await login(customer.email, password);
    assert.equal(success.statusCode, 200);
    assert.equal(verifyToken(success.body.token).sub, customer.id);
  } finally { env.turnstileSecretKey = ""; }
});

test("el acceso de cliente con un CAPTCHA de acción login funciona después de tres fallos", async t => {
  env.turnstileSecretKey = "test-only-placeholder";
  try {
    for (let i = 0; i < 3; i += 1) {
      const failed = await login(customer.email);
      assert.equal(failed.body.captchaRequired, i === 2 ? true : undefined);
    }
    t.mock.method(global, "fetch", async (_url, options) => {
      assert.equal(options.body.get("response"), "public-login-token");
      return Response.json({ success: true, action: "login", hostname: "localhost" });
    });
    const success = await login(customer.email, password, "192.0.2.1", { captchaToken: "public-login-token" });
    assert.equal(success.statusCode, 200);
    assert.equal(verifyToken(success.body.token).sub, customer.id);
    await repository.withAccount(customer.email, state => assert.equal(state.password.failures, 0));
  } finally { env.turnstileSecretKey = ""; }
});

async function enroll() {
  const start = await login(admin.email, password);
  assert.equal(start.body.token, undefined);
  assert.equal(start.body.enrollmentRequired, true);
  assert.match(start.body.qrCode, /^data:image\/png;base64,/);
  await repository.withAccount(admin.email, state => assert.equal(state.mfa, undefined));
  assert.throws(() => verifyToken(start.body.pendingToken));
  const confirmed = await verify(start.body.pendingToken, otp.generateSync({ secret: start.body.manualKey }));
  assert.equal(confirmed.statusCode, 200);
  return { start, confirmed };
}

test("admin recibe token pendiente; inscripción confirma un código antes de guardar secreto cifrado y ocho códigos hashed", async () => {
  const { start, confirmed } = await enroll();
  assert.equal(verifyToken(confirmed.body.token).mfa, true);
  assert.equal(confirmed.body.recoveryCodes.length, 8);
  await repository.withAccount(admin.email, state => {
    assert.notEqual(state.mfa.secret, start.body.manualKey);
    assert.equal(security.decrypt(state.mfa.secret, admin.email), start.body.manualKey);
    assert.throws(() => security.decrypt(state.mfa.secret, customer.email));
    assert.equal(state.mfa.recoveryHashes.length, 8);
    for (const code of confirmed.body.recoveryCodes) assert.ok(!JSON.stringify(state).includes(code));
  });
  assert.equal((await verify(start.body.pendingToken, otp.generateSync({ secret: start.body.manualKey }))).statusCode, 401);
  const next = await login(admin.email, password);
  assert.equal(next.body.enrollmentRequired, false);
  assert.equal(next.body.manualKey, undefined);
  // The same TOTP time step cannot be used twice, even with a new pending token.
  assert.equal((await verify(next.body.pendingToken, otp.generateSync({ secret: start.body.manualKey }))).statusCode, 401);
});

test("TOTP incorrecto se limita por cuenta; contraseña correcta no reinicia fallos TOTP; recuperación válida se consume una sola vez", async t => {
  const { start, confirmed } = await enroll();
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const next = await login(admin.email, password);
  let wrongCode = "000000";
  while (otp.verifySync({ secret: start.body.manualKey, token: wrongCode, epochTolerance: 30 }).valid) {
    wrongCode = String(Number(wrongCode) + 1).padStart(6, "0");
  }
  for (let i = 0; i < 5; i += 1) {
    const res = await verify(next.body.pendingToken, wrongCode);
    assert.equal(res.statusCode, i === 4 ? 429 : 401);
  }
  const fresh = await login(admin.email, password);
  const code = confirmed.body.recoveryCodes[0];
  assert.equal((await verify(fresh.body.pendingToken, code)).headers["Retry-After"], "60");
  now += 60000;
  const recovered = await verify(fresh.body.pendingToken, code);
  assert.equal(recovered.statusCode, 200);
  assert.equal(recovered.body.recoveryCodes, undefined);
  assert.equal(verifyToken(recovered.body.token).mfa, true);
  const third = await login(admin.email, password);
  const reused = await verify(third.body.pendingToken, code);
  assert.equal(reused.statusCode, 401);
  await repository.withAccount(admin.email, state => assert.equal(state.totp.failures, 1));
});

test("consumo concurrente del mismo código de recuperación solo emite una sesión", async () => {
  const { confirmed } = await enroll();
  const first = await login(admin.email, password);
  const second = await login(admin.email, password);
  const code = confirmed.body.recoveryCodes[0];
  const results = await Promise.all([verify(first.body.pendingToken, code), verify(second.body.pendingToken, code)]);
  assert.deepEqual(results.map(result => result.statusCode).sort(), [200, 401]);
});

test("pending expirado, alterado o de una sesión revocada no emite JWT", async t => {
  const start = await login(admin.email, password);
  const correct = otp.generateSync({ secret: start.body.manualKey });
  assert.equal((await verify(start.body.pendingToken + "x", correct)).statusCode, 401);
  admin.sessionVersion += 1;
  assert.equal((await verify(start.body.pendingToken, correct)).statusCode, 401);
  admin.sessionVersion = 0;
  const now = Date.now();
  t.mock.method(Date, "now", () => now + 6 * 60 * 1000);
  assert.equal((await verify(start.body.pendingToken, correct)).statusCode, 401);
});

test("tokens administrativos anteriores sin MFA no autorizan; usuarios normales mantienen su acceso", async () => {
  for (const [user, mfa, expected] of [[admin, false, 401], [admin, true, 200], [customer, false, 200]]) {
    const res = response();
    let authorized = false;
    await requireAuth({ headers: { authorization: `Bearer ${signToken({ sub: user.id, sv: 0, mfa })}` } }, res, () => { authorized = true; });
    assert.equal(authorized, expected === 200);
    assert.equal(res.statusCode, expected);
  }
});

test("Google administrativo también exige inscripción TOTP; Google de cliente conserva su sesión normal", async t => {
  const { OAuth2Client } = require("google-auth-library");
  let current = admin;
  t.mock.method(OAuth2Client.prototype, "verifyIdToken", async () => ({ getPayload: () => ({ email: current.email, email_verified: true, sub: "verified-google-subject" }) }));
  t.mock.method(users, "findOrCreateGoogleUser", async () => current);
  const adminResponse = response();
  await auth.googleAuth({ body: { credential: "test-google-token" } }, adminResponse, error => { throw error; });
  assert.equal(adminResponse.body.token, undefined);
  assert.equal(adminResponse.body.enrollmentRequired, true);
  assert.equal(security.verifyPending(adminResponse.body.pendingToken).sub, admin.id);
  current = customer;
  const customerResponse = response();
  await auth.googleAuth({ body: { credential: "test-google-token" } }, customerResponse, error => { throw error; });
  assert.equal(verifyToken(customerResponse.body.token).sub, customer.id);
  assert.equal(customerResponse.body.pendingToken, undefined);
});

test("registro de fallos contiene fecha, correo, IP y motivo, se limita a los últimos 500 sin códigos ni contraseñas", async () => {
  await login(customer.email);
  const log = await repository.failedAttempts();
  assert.equal(log[0].email, customer.email);
  assert.equal(log[0].ip, "192.0.2.1");
  assert.ok(!Number.isNaN(Date.parse(log[0].timestamp)));
  assert.deepEqual(Object.keys(log[0]).sort(), ["email", "ip", "reason", "timestamp"]);
  for (let i = 0; i < repository.MAX_EVENTS; i += 1) await repository.recordFailure(`unknown-${i}@example.test`, "192.0.2.3", "Contraseña inválida");
  assert.equal((await repository.failedAttempts()).length, repository.MAX_EVENTS);
  assert.equal((await repository.failedAttempts())[0].email, "unknown-499@example.test");
});

test("producción exige clave AES válida y no usa el valor de desarrollo", () => {
  for (const key of ["", "corta", "z".repeat(64)]) {
    const result = spawnSync(process.execPath, ["-e", "require('./src/config/env')"], {
      cwd: require("node:path").join(__dirname, ".."), encoding: "utf8",
      env: { ...process.env, NODE_ENV: "production", JWT_SECRET: "test-jwt-secret-with-at-least-32-characters", TOTP_ENCRYPTION_KEY: key },
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /TOTP_ENCRYPTION_KEY/);
  }
});
