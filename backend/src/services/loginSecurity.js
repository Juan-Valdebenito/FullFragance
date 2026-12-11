const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const otp = require("otplib");
const QRCode = require("qrcode");
const env = require("../config/env");
const { signToken } = require("../utils/jwt");
const users = require("../models/userRepository");

let warned = false;
function turnstileEnabled() {
  if (!env.turnstileSecretKey && !warned) {
    console.warn("TURNSTILE_SECRET_KEY no configurada: se omite Turnstile.");
    warned = true;
  }
  return Boolean(env.turnstileSecretKey);
}
turnstileEnabled();

async function verifyCaptcha(token, ip) {
  if (!turnstileEnabled()) return true;
  if (typeof token !== "string" || !token || token.length > 2048) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret: env.turnstileSecretKey, response: token, ...(ip ? { remoteip: ip } : {}) }),
      signal: AbortSignal.timeout(8000),
    });
    const data = await response.json();
    return response.ok && data.success === true && ["login", "admin-login"].includes(data.action) &&
      env.frontendOrigins.some(origin => new URL(origin).hostname === data.hostname);
  } catch { return false; }
}

function retryAfter(counter, now = Date.now()) {
  return Math.max(0, Math.ceil(((counter.blockedUntil || 0) - now) / 1000));
}

function fail(counter, now = Date.now()) {
  // Traffic during a wait never moves its deadline. An idle account recovers automatically.
  if (retryAfter(counter, now)) return;
  resetIfIdle(counter, now);
  counter.failures = (counter.failures || 0) + 1;
  counter.lastFailure = now;
  if (counter.failures >= 5) {
    const minutes = counter.failures === 5 ? 1 : counter.failures === 6 ? 5 : 15;
    counter.blockedUntil = now + minutes * 60 * 1000;
  }
}
function reset(counter) { counter.failures = 0; counter.blockedUntil = 0; counter.lastFailure = 0; }
function resetIfIdle(counter, now = Date.now()) {
  if (now - (counter.lastFailure || 0) > 30 * 60 * 1000) reset(counter);
}
function waiting(counter, now = Date.now()) {
  const seconds = retryAfter(counter, now);
  return seconds ? { status: 429, retryAfter: seconds, body: { error: `Demasiados intentos. Espera ${seconds} segundos antes de intentar nuevamente.` } } : null;
}

function encryptionKey() {
  if (env.totpEncryptionKey) return Buffer.from(env.totpEncryptionKey, "hex");
  // Stable for local development only; production configuration refuses this fallback.
  return crypto.createHash("sha256").update(`totp-dev:${env.jwtSecret}`).digest();
}
function encrypt(secret, email) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", encryptionKey(), iv);
  cipher.setAAD(Buffer.from(email));
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map(value => value.toString("base64")).join(".");
}
function decrypt(value, email) {
  const [iv, tag, ciphertext] = value.split(".").map(part => Buffer.from(part, "base64"));
  const decipher = crypto.createDecipheriv("aes-256-gcm", encryptionKey(), iv);
  decipher.setAAD(Buffer.from(email));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}
function recoveryHash(code) { return crypto.createHash("sha256").update(code.trim().toUpperCase()).digest("hex"); }

async function beginSecondFactor(user, state) {
  const id = crypto.randomUUID();
  const enrollment = !state.mfa;
  const secret = enrollment ? otp.generateSecret() : null;
  const pendingToken = jwt.sign({ sub: user.id, email: user.email, sv: user.sessionVersion, jti: id,
    purpose: "admin-totp", cv: state.challengeVersion || 0, ...(secret ? { enrollmentSecret: encrypt(secret, user.email) } : {}) }, env.jwtSecret,
  { algorithm: "HS256", audience: "admin-totp", expiresIn: "5m" });
  const body = { pendingToken, totpRequired: true, enrollmentRequired: enrollment };
  if (secret) {
    body.manualKey = secret;
    body.qrCode = await QRCode.toDataURL(otp.generateURI({ issuer: "FullFragance", label: user.email, secret }));
  }
  return { status: 200, body };
}

function verifyPending(token) {
  const payload = jwt.verify(token, env.jwtSecret, { algorithms: ["HS256"], audience: "admin-totp" });
  if (payload.purpose !== "admin-totp" || !payload.jti || !payload.email || !payload.sub) throw new Error("Token pendiente inválido.");
  return payload;
}

function completeSecondFactor(user, state, pending, code) {
  if (pending.cv !== (state.challengeVersion || 0) || pending.sv !== user.sessionVersion || Boolean(pending.enrollmentSecret) === Boolean(state.mfa)) {
    return { status: 401, reason: "Acceso TOTP pendiente revocado", body: { error: "El acceso pendiente expiró. Inicia sesión nuevamente." } };
  }
  let valid = false;
  const secret = decrypt(state.mfa?.secret || pending.enrollmentSecret, user.email);
  if (typeof code === "string" && /^\d{6}$/.test(code)) {
    const result = otp.verifySync({ secret, token: code, epochTolerance: 30,
      ...(state.mfa?.lastTimeStep !== undefined ? { afterTimeStep: state.mfa.lastTimeStep } : {}) });
    valid = result.valid;
    if (valid && state.mfa) state.mfa.lastTimeStep = result.timeStep;
    if (valid && !state.mfa) state.mfa = { secret: pending.enrollmentSecret, lastTimeStep: result.timeStep, recoveryHashes: [] };
  } else if (state.mfa && typeof code === "string" && /^[A-Fa-f0-9]{8}-[A-Fa-f0-9]{8}$/.test(code)) {
    const hash = recoveryHash(code);
    const index = state.mfa.recoveryHashes.indexOf(hash);
    valid = index >= 0;
    if (valid) state.mfa.recoveryHashes.splice(index, 1);
  }
  if (!valid) return null;
  // Consume every outstanding challenge atomically. New password attempts never
  // invalidate an existing challenge, so an attacker cannot evict a legitimate login.
  state.challengeVersion = (state.challengeVersion || 0) + 1;
  reset(state.totp);
  const body = { token: signToken({ sub: user.id, sv: user.sessionVersion, mfa: true }), user: users.toPublic(user) };
  if (pending.enrollmentSecret) {
    body.recoveryCodes = Array.from({ length: 8 }, () => `${crypto.randomBytes(4).toString("hex")}-${crypto.randomBytes(4).toString("hex")}`.toUpperCase());
    state.mfa.recoveryHashes = body.recoveryCodes.map(recoveryHash);
  }
  return { status: 200, body };
}

module.exports = { turnstileEnabled, verifyCaptcha, retryAfter, fail, reset, resetIfIdle, waiting,
  beginSecondFactor, verifyPending, completeSecondFactor, encrypt, decrypt };
