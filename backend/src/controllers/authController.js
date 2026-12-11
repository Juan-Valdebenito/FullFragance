const bcrypt = require("bcryptjs");
const { OAuth2Client } = require("google-auth-library");
const userRepository = require("../models/userRepository");
const { signToken } = require("../utils/jwt");
const { googleClientId } = require("../config/env");
const { isPlainObject, normalizedEmail, normalizedName, validPassword } = require("../utils/validation");

const googleClient = new OAuth2Client();
const securityRepository = require("../models/loginSecurityRepository");
const security = require("../services/loginSecurity");
// A missing user still pays the same bcrypt cost as an account with a password.
const dummyPasswordHash = bcrypt.hashSync("comparación-de-credenciales-inexistentes", 12);

function sendResult(res, result) {
  res.set("Cache-Control", "no-store");
  if (result.retryAfter) res.set("Retry-After", String(result.retryAfter));
  return res.status(result.status).json(result.body);
}

async function register(req, res, next) {
  try {
    if (!isPlainObject(req.body)) return res.status(400).json({ error: "El cuerpo de la solicitud no es válido." });
    const name = normalizedName(req.body.name);
    const email = normalizedEmail(req.body.email);
    const password = req.body.password;
    if (!name || !email || !validPassword(password)) {
      return res.status(400).json({ error: "Indica nombre, correo válido y una contraseña de 10 a 128 caracteres que incluya letras y números." });
    }
    if (userRepository.roleForEmail(email) === "admin") {
      return res.status(403).json({ error: "Este correo requiere acceso administrativo verificado." });
    }
    if (await userRepository.findByEmail(email)) return res.status(409).json({ error: "Ya existe una cuenta con ese correo." });

    const user = await userRepository.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
    res.status(201).json({ token: signToken({ sub: user.id, sv: user.sessionVersion }), user: userRepository.toPublic(user) });
  } catch (err) { next(err); }
}

async function login(req, res, next) {
  try {
    if (!isPlainObject(req.body)) return res.status(400).json({ error: "El cuerpo de la solicitud no es válido." });
    const email = normalizedEmail(req.body.email);
    const password = req.body.password;
    if (!email || typeof password !== "string" || password.length > 128) return res.status(400).json({ error: "Correo y contraseña son obligatorios." });
    const result = await securityRepository.withAccount(email, async state => {
      security.resetIfIdle(state.password);
      const wait = security.waiting(state.password);
      if (wait) return { ...wait, reason: "Contraseña: intento durante la espera" };
      if ((state.password.failures || 0) >= 3 && security.turnstileEnabled() &&
          !(await security.verifyCaptcha(req.body.captchaToken, req.ip))) {
        return { status: 401, reason: "Verificación Turnstile fallida", body: { error: "Completa la verificación de seguridad.", captchaRequired: true } };
      }
      const user = await userRepository.findByEmail(email);
      const matches = await bcrypt.compare(password, user?.passwordHash || dummyPasswordHash);
      if (!user?.passwordHash || !matches) {
        security.fail(state.password);
        return { ...(security.waiting(state.password) || { status: 401, body: { error: "Credenciales inválidas." } }),
          reason: "Contraseña inválida", captchaRequired: state.password.failures >= 3 && security.turnstileEnabled() };
      }
      security.reset(state.password);
      if (user.role === "admin") return security.beginSecondFactor(user, state);
      return { status: 200, body: { token: signToken({ sub: user.id, sv: user.sessionVersion }), user: userRepository.toPublic(user) } };
    });
    if (result.reason) await securityRepository.recordFailure(email, req.ip, result.reason);
    if (result.captchaRequired) result.body.captchaRequired = true;
    return sendResult(res, result);
  } catch (err) { next(err); }
}

async function me(req, res, next) {
  try {
    const user = await userRepository.findById(req.userId);
    if (!user) return res.status(404).json({ error: "Usuario no encontrado." });
    res.json({ user: userRepository.toPublic(user) });
  } catch (err) { next(err); }
}

async function googleAuth(req, res, next) {
  try {
    const idToken = isPlainObject(req.body) ? (req.body.credential || req.body.idToken) : null;
    if (!googleClientId) return res.status(503).json({ error: "El acceso con Google no está configurado en el servidor." });
    if (!idToken || typeof idToken !== "string") return res.status(400).json({ error: "No se recibió una credencial válida de Google." });

    // El navegador no es una fuente confiable: sólo usamos datos firmados por Google.
    const ticket = await googleClient.verifyIdToken({ idToken, audience: googleClientId });
    const payload = ticket.getPayload();
    if (!payload?.email || !payload.email_verified || !payload.sub) {
      return res.status(401).json({ error: "Google no entregó un correo verificado para esta cuenta." });
    }

    const email = payload.email.trim().toLowerCase();
    const user = await userRepository.findOrCreateGoogleUser({
      name: payload.name || email.split("@")[0],
      email,
      googleId: payload.sub,
      picture: payload.picture || null,
    });
    if (user.role === "admin") {
      return sendResult(res, await securityRepository.withAccount(email, state => security.beginSecondFactor(user, state)));
    }
    res.json({ token: signToken({ sub: user.id, sv: user.sessionVersion }), user: userRepository.toPublic(user) });
  } catch (err) {
    if (err.message?.includes("Token used too late") || err.message?.includes("Wrong recipient") || err.message?.includes("Invalid token")) {
      return res.status(401).json({ error: "La credencial de Google no es válida o ya expiró." });
    }
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    await userRepository.invalidateSessions(req.userId);
    res.status(204).send();
  } catch (err) { next(err); }
}

async function verifyTotp(req, res, next) {
  let pending;
  try {
    pending = security.verifyPending(req.body?.pendingToken);
  } catch {
    try { await securityRepository.recordFailure("desconocido", req.ip, "Acceso TOTP pendiente inválido o expirado"); }
    catch (err) { return next(err); }
    return res.status(401).json({ error: "El acceso pendiente expiró. Inicia sesión nuevamente." });
  }
  try {
    const result = await securityRepository.withAccount(pending.email, async state => {
      const wait = security.waiting(state.totp);
      if (wait) return { ...wait, reason: "TOTP: intento durante la espera" };
      const user = await userRepository.findById(pending.sub);
      if (!user || user.role !== "admin" || user.email !== pending.email) {
        return { status: 401, body: { error: "El acceso pendiente ya no es válido." } };
      }
      const completed = security.completeSecondFactor(user, state, pending, req.body.code);
      if (completed) return completed;
      security.fail(state.totp);
      return { ...(security.waiting(state.totp) || { status: 401, body: { error: "Código de verificación inválido." } }), reason: "Código TOTP o recuperación inválido" };
    });
    if (result.reason) await securityRepository.recordFailure(pending.email, req.ip, result.reason);
    return sendResult(res, result);
  } catch (err) { next(err); }
}

async function failedAttempts(_req, res, next) {
  try { res.set("Cache-Control", "no-store").json({ attempts: await securityRepository.failedAttempts() }); }
  catch (err) { next(err); }
}

module.exports = { register, login, me, googleAuth, logout, verifyTotp, failedAttempts };
