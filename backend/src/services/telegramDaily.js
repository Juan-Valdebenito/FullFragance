const { query } = require('../data/pgDatabase');
const { createTelegramApi, offersMessage } = require('./telegram');
const catalog = require('./telegramCatalog');

const santiagoDay = date => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);

async function claimDay(key) {
  const result = await query('INSERT INTO app_metadata (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING RETURNING key', [key, 'claimed']);
  return result.rows.length > 0;
}

function createDaily({ api = createTelegramApi(), top = catalog.top, claim = claimDay, channel = process.env.TELEGRAM_CHANNEL_ID, enabled = Boolean(process.env.TELEGRAM_BOT_TOKEN), now = () => new Date(), log = console.info } = {}) {
  return async () => {
    if (!channel || !enabled) {
      log('[telegram daily] Inactivo: falta TELEGRAM_CHANNEL_ID o TELEGRAM_BOT_TOKEN');
      return { status: 'disabled' };
    }
    const items = await top();
    if (!items.length) return { status: 'empty' };
    const day = santiagoDay(now());
    if (!await claim(`telegram:daily:${day}`)) return { status: 'already_claimed', day };
    // Claim antes del envío: ante un timeout ambiguo NO reenviar automáticamente.
    // Telegram no ofrece idempotency keys; se prioriza no duplicar el post.
    const message = await api('sendMessage', { chat_id: channel, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...offersMessage(items) });
    return { status: 'posted', day, messageId: message.message_id };
  };
}
module.exports = { createDaily, claimDay, santiagoDay };
