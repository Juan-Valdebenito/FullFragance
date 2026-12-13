const { createHash, timingSafeEqual } = require("node:crypto");
const { isIP } = require("node:net");

/**
 * Limitador en memoria para desarrollo y despliegues de una sola instancia.
 * Si la API escala a varias instancias, sustituir el almacenamiento por Redis
 * para que el límite sea compartido entre procesos.
 */
function createRateLimiter({ windowMs, max, message, keyGenerator = (req) => req.ip || "unknown" }) {
  const entries = new Map();

  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = String(keyGenerator(req));
    const entry = entries.get(key);
    const current = !entry || entry.resetAt <= now ? { count: 0, resetAt: now + windowMs } : entry;

    current.count += 1;
    entries.set(key, current);

    // Limpieza oportunista para que el mapa no crezca indefinidamente.
    if (entries.size > 2_000) {
      for (const [storedKey, value] of entries) {
        if (value.resetAt <= now) entries.delete(storedKey);
      }
    }

    res.set("RateLimit-Limit", String(max));
    res.set("RateLimit-Remaining", String(Math.max(0, max - current.count)));
    res.set("RateLimit-Reset", String(Math.ceil(current.resetAt / 1000)));

    if (current.count > max) {
      res.set("Retry-After", String(Math.ceil((current.resetAt - now) / 1000)));
      return res.status(429).json({ error: message || "Demasiadas solicitudes. Inténtalo de nuevo más tarde." });
    }

    next();
  };
}

// Only the authenticated Next server may supply a visitor identity. Never trust
// an arbitrary X-Forwarded-For value or accept an unset/short shared secret.
function trustedFrontend(req, secret = process.env.API_INTERNAL_TOKEN) {
  const token = req.get("X-Internal-Token");
  if (typeof secret !== "string" || secret.length < 32 || typeof token !== "string" || token.length > 512) return false;
  const digest = value => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(token), digest(secret));
}

function createApiRateLimiter({ windowMs = 15 * 60 * 1000, max = 600, serverMax = 20000 } = {}) {
  const publicLimiter = createRateLimiter({ windowMs, max });
  const visitorLimiter = createRateLimiter({ windowMs, max, keyGenerator: req => req.get("X-Internal-Client-IP") });
  const serverLimiter = createRateLimiter({ windowMs, max: serverMax, keyGenerator: () => "frontend" });
  return (req, res, next) => {
    if (!trustedFrontend(req)) return publicLimiter(req, res, next);
    const ip = req.get("X-Internal-Client-IP");
    if (typeof ip === "string" && isIP(ip)) return visitorLimiter(req, res, next);
    // Static generation and cache revalidation have no visitor. They retain a
    // bounded server budget, separate from both visitors and public traffic.
    return serverLimiter(req, res, next);
  };
}

function authKey(req) {
  const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
  return `${req.ip || "unknown"}:${email}`;
}

module.exports = { createRateLimiter, createApiRateLimiter, trustedFrontend, authKey };
