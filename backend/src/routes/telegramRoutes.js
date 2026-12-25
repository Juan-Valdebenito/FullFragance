const { Router } = require('express');
const { validSecret, createBot } = require('../services/telegram');
const { createDaily } = require('../services/telegramDaily');

function createTelegramRouter({ bot = createBot(), daily = createDaily(), enabled = Boolean(process.env.TELEGRAM_BOT_TOKEN), secret = process.env.TELEGRAM_WEBHOOK_SECRET } = {}) {
  const router = Router();
  router.use((req, res, next) => validSecret(req.get('X-Telegram-Bot-Api-Secret-Token'), secret) ? next() : res.sendStatus(401));
  router.post('/webhook', (req, res) => {
    res.sendStatus(200);
    if (enabled) setImmediate(() => Promise.resolve().then(() => bot(req.body)).catch(() => console.error('[telegram] No se pudo procesar una actualización')));
  });
  router.post('/daily', async (_req, res) => {
    try { res.json(await daily()); }
    catch { console.error('[telegram daily] Falló la publicación; revisar el canal antes de reintentar'); res.status(503).json({ error: 'No se pudo publicar' }); }
  });
  return router;
}
module.exports = { createTelegramRouter };
