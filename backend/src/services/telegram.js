const { createHash, timingSafeEqual } = require('node:crypto');

const COMMANDS = [
  ['start', 'Bienvenida'], ['ayuda', 'Ver comandos'], ['buscar', 'Buscar un perfume'],
  ['precio', 'Comparar precios de un perfume'], ['top', 'Las 10 mejores ofertas de hoy'],
  ['nuevas', 'Mayores bajas desde el registro anterior'], ['tiendas', 'Tiendas comparadas'],
].map(([command, description]) => ({ command, description }));

function validSecret(value, secret = process.env.TELEGRAM_WEBHOOK_SECRET) {
  if (typeof secret !== 'string' || !secret || typeof value !== 'string' || value.length > 512) return false;
  const digest = text => createHash('sha256').update(text).digest();
  return timingSafeEqual(digest(value), digest(secret));
}

function parseCommand(text) {
  text = typeof text === 'string' ? text.trim().slice(0, 200) : '';
  const match = text.match(/^\/([a-z]+)(?:@([a-z0-9_]+))?(?:\s+([\s\S]*))?$/i);
  if (match?.[2] && match[2].toLowerCase() !== 'fullfragancebot') return { command: 'ignore', query: '' };
  return match ? { command: match[1].toLowerCase(), query: (match[3] || '').trim() }
    : { command: text.startsWith('/') ? 'ayuda' : 'buscar', query: text };
}

const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = value => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 }).format(value || 0);
const detailUrl = id => `https://fullfragance.cl/perfumes/${encodeURIComponent(id)}?utm_source=telegram&utm_medium=bot`;
const label = value => escapeHtml(String(value ?? '').slice(0, 110));

function productText(item) {
  const { product, prices = [], minPrice, maxPrice } = item;
  const best = prices.find(p => p.available && p.price === minPrice) || prices.find(p => p.price === minPrice);
  return `<b>${label(product.name)}</b>\n${label(product.brand)} · ${label(product.unit || 'Presentación no informada')}\n`
    + `${money(minPrice)}${best ? ` en ${label(best.storeName)}` : ''}${product.available === false ? ' (sin stock)' : ''}\n`
    + `Ahorras ${money(Math.max(0, maxPrice - minPrice))} frente a la tienda más cara · ${prices.length} tiendas`;
}

function productMessage(item, withPrices = false) {
  let text = productText(item);
  if (withPrices) text += '\n\n' + [...item.prices].sort((a, b) => a.price - b.price)
    .map(p => `${label(p.storeName)}: ${money(p.price)}${p.available ? '' : ' (sin stock)'}`).join('\n');
  return { text, reply_markup: { inline_keyboard: [[{ text: 'Ver en FullFragance', url: detailUrl(item.product.id) }]] } };
}

function offersMessage(items, title = '🔥 Las mejores ofertas de hoy') {
  const lines = items.slice(0, 10).map((item, i) => `${i + 1}. <a href="${escapeHtml(detailUrl(item.product.id))}">${label(item.product.name)}</a> · ${label(item.product.unit)}\n`
    + `${money(item.minPrice)} · Ahorro ${money(Math.max(0, item.maxPrice - item.minPrice))}`);
  return { text: `<b>${escapeHtml(title)}</b>\n\n${lines.join('\n\n') || 'Todavía no hay ofertas disponibles. Vuelve a intentarlo más tarde.'}` };
}

function createTelegramApi({ token = process.env.TELEGRAM_BOT_TOKEN, fetchImpl = fetch } = {}) {
  return async (method, body) => {
    if (!token) throw new Error('Telegram deshabilitado');
    // Nunca propagar errores de fetch: pueden contener la URL con el token.
    try {
      const response = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) throw new Error('API error');
      return result.result;
    } catch { throw new Error('No se pudo completar la solicitud a Telegram'); }
  };
}

const HELP = '¡Hola! Soy FullFragance 🇨🇱. Compara perfumes y encuentra un mejor precio.\n\n'
  + '/buscar nombre — hasta 5 resultados\n/precio nombre — precios por tienda\n/top — 10 ofertas de hoy\n/nuevas — últimas bajas de precio\n/tiendas — tiendas comparadas\n/ayuda — comandos\n\nTambién puedes escribir el nombre del perfume directamente.';

function createBot({ catalog = require('./telegramCatalog'), api = createTelegramApi() } = {}) {
  const chats = new Map();
  const seen = new Map();
  return async update => {
    const message = update?.message;
    if (!message || typeof message.text !== 'string' || !Number.isSafeInteger(message.chat?.id)) return;
    // Sólo chats privados: no responder comandos de terceros en grupos/canales.
    if (message.chat.type !== 'private') return;
    const now = Date.now();
    for (const [key, until] of seen) if (until <= now) seen.delete(key);
    for (const [key, entry] of chats) if (entry.until <= now) chats.delete(key);
    if (seen.has(update.update_id)) return;
    if (seen.size >= 10000 || chats.size >= 10000) return;
    const budget = chats.get(message.chat.id) || { count: 0, until: now + 60000 };
    chats.set(message.chat.id, budget);
    if (++budget.count > 10) return;
    seen.set(update.update_id, now + 300000);
    const send = payload => api('sendMessage', { chat_id: message.chat.id, parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...payload });
    const { command, query } = parseCommand(message.text);
    if (command === 'ignore') return;
    if (command === 'start' || command === 'ayuda') return send({ text: HELP });
    if (command === 'buscar' || command === 'precio') {
      if (!query) return send({ text: `Escribe /${command} y el nombre del perfume. Por ejemplo: /${command} Yara` });
      const items = await catalog.search(query, command === 'precio' ? 1 : 5);
      if (!items.length) return send({ text: `No encontré “${escapeHtml(query)}”. Revisa la ortografía o <a href="https://fullfragance.cl/dashboard?q=${escapeHtml(encodeURIComponent(query))}">busca en FullFragance</a>.` });
      for (const item of items) await send(productMessage(item, command === 'precio'));
      return;
    }
    if (command === 'top') return send(offersMessage(await catalog.top()));
    if (command === 'nuevas') {
      const drops = await catalog.drops();
      if (!drops.length) return send(offersMessage(await catalog.top(), 'Sin bajas comparables en el historial; estas son las ofertas de hoy'));
      return send(offersMessage(drops, '📉 Mayores bajas desde el registro anterior'));
    }
    if (command === 'tiendas') return send({ text: '<b>Tiendas que comparamos</b>\n\n' + (await catalog.stores()).map(([name, count]) => `${label(name)}: ${count} perfumes`).join('\n') });
    return send({ text: HELP });
  };
}

module.exports = { COMMANDS, validSecret, parseCommand, escapeHtml, money, detailUrl, productText, productMessage, offersMessage, createTelegramApi, createBot };
