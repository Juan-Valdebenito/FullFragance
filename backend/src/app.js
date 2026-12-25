const express = require("express");
const compression = require("compression");
const cors = require("cors");
const morgan = require("morgan");
const swaggerUi = require("swagger-ui-express");

const openapi = require("./docs/openapi");
const apiRoutes = require("./routes");
const { query } = require("./data/pgDatabase");
const { databaseUrl } = require("./config/env");
const { notFoundHandler, errorHandler } = require("./middleware/errorHandler");
const imageController = require("./controllers/imageController");
const { isProduction, trustProxy } = require("./config/env");
const { createRateLimiter, createApiRateLimiter, authKey } = require("./middleware/rateLimit");
const { securityHeaders, corsOptions } = require("./middleware/security");
const { verifyPending } = require("./services/loginSecurity");

const app = express();

app.disable("x-powered-by");
app.set("trust proxy", trustProxy);
app.use(securityHeaders);
app.use(compression());
app.use(cors(corsOptions()));
app.use(express.json({ limit: "100kb", strict: true }));
app.use(morgan("dev"));

// Telegram se autentica con su propio secreto, antes del presupuesto público
// por IP: sus servidores comparten un pequeño número de direcciones.
app.use("/api/telegram", require("./routes/telegramRoutes").createTelegramRouter());

const apiLimiter = createApiRateLimiter();
const loginLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  keyGenerator: authKey,
  message: "Demasiados intentos de inicio de sesión. Inténtalo nuevamente en 15 minutos.",
});
const loginIpLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 20 });
const googleLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: 10 });
const registrationLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  message: "Demasiados registros desde esta red. Inténtalo nuevamente más tarde.",
});
const analyticsLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60 });

// Image fallbacks must not exhaust the budget for catalog/search requests.
// Keep the image proxy bounded independently (including cache hits).
app.use("/api/images", createRateLimiter({ windowMs: 15 * 60 * 1000, max: 600 }));
app.get("/api/images/ripley/:sku?", imageController.ripleyImage);
app.use("/api", apiLimiter);
app.use("/api/auth/login", loginIpLimiter, loginLimiter);
app.use("/api/auth/totp", loginIpLimiter, createRateLimiter({
  windowMs: 15 * 60 * 1000, max: 5,
  keyGenerator(req) {
    let email = "";
    try { email = verifyPending(req.body?.pendingToken).email; } catch { /* Invalid challenges share an IP bucket. */ }
    return `${req.ip || "unknown"}:${email}`;
  },
}));
app.use("/api/auth/google", googleLimiter);
app.use("/api/auth/register", registrationLimiter);
app.use(["/api/analytics/page-view", "/api/analytics/outbound-click"], analyticsLimiter);
// text/plain evita el preflight de CORS al enviar beacons a otro origen.
app.use("/api/analytics/outbound-click", express.json({ type: "text/plain", limit: "2kb", strict: true }));

if (!isProduction) {
  app.get("/api/openapi.json", (_req, res) => res.json(openapi));
  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(openapi, {
      customSiteTitle: "FullFragance API - Swagger",
      swaggerOptions: { persistAuthorization: false },
    })
  );
}

app.use("/api", apiRoutes);
app.get("/", (_req, res) => res.json({ name: "FullFragance API", frontend: "http://localhost:3001" }));

// Pensado para un monitor externo (UptimeRobot, etc.): a diferencia de "/", sí
// toca la base de datos, para que el ping también evite que Neon suspenda el
// cómputo por inactividad.
app.get("/api/health", async (_req, res) => {
  try {
    await query("SELECT 1");
    // Sólo el host (sin usuario ni contraseña), para confirmar a simple vista
    // a qué proveedor está conectado el backend ahora mismo.
    const dbHost = databaseUrl ? new URL(databaseUrl).hostname : null;
    res.json({ ok: true, dbHost });
  } catch (error) {
    res.status(503).json({ ok: false, error: error.message });
  }
});

app.use("/api", notFoundHandler);
app.use(errorHandler);

module.exports = app;
