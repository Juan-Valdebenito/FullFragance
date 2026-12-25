const { cleanBrand, decodeEntities, volumeOf, concentrationOf, isSet } = require('../models/productMatcher');
const { savingsForOffers } = require('../models/bestDeals');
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
const STORE_HOSTS = {
  'falabella-cl': 'falabella.com', 'ripley-cl': 'simple.ripley.cl', 'alisha-cl': 'alishaperfumes.cl',
  'silk-cl': 'silkperfumes.cl', 'elite-cl': 'eliteperfumes.cl', 'cosmetic-cl': 'cosmetic.cl',
  'avinari-cl': 'avinari.cl', 'paris-cl': 'paris.cl', 'abc-cl': 'abc.cl', 'preunic-cl': 'preunic.cl',
  'lodoro-cl': 'lodoro.cl', 'leparis-cl': 'leparisparfums.com', 'dreams-cl': 'dreamsparfums.cl', 'hites-cl': 'hites.com',
};
function storeUrl(value, source, { utmSource = 'telegram', utmMedium = 'bot' } = {}) {
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.href.length > 2048) return null;
    // Preserve query strings, signatures and fragments verbatim. Only decorate
    // simple HTTPS product URLs on the known store host; never rewrite redirects.
    if (url.protocol === 'https:' && !url.search && !url.hash && !url.port
      && url.hostname.replace(/^www\./, '') === STORE_HOSTS[source]) {
      url.searchParams.set('utm_source', utmSource);
      url.searchParams.set('utm_medium', utmMedium);
      return url.href;
    }
    return value;
  } catch { return null; }
}
function photoUrl(value) {
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}
const label = value => escapeHtml(String(value ?? '').slice(0, 110));

const neatCase = text => text.replace(/\p{L}[\p{L}\p{M}]*/gu, word =>
  word === word.toUpperCase() || word === word.toLowerCase() ? word[0].toUpperCase() + word.slice(1).toLowerCase() : word);

function productName(product) {
  const brand = decodeEntities(cleanBrand(product.brand) || '');
  const brandPattern = brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let name = decodeEntities(product.name || '');
  if (brandPattern) name = name.replace(new RegExp(`\\b${brandPattern}\\b`, 'gi'), '');
  name = name.replace(/^\s*(?:perfume|fragancia)\s*(?:(?:para|de)\s+)?(?:(?:unisex|hombre|mujer|masculino|femenino)\s*)?/i, '');
  const set = isSet({ ...product, presentation: product.unit });
  if (!set) name = name.replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|cl|oz|l)\b/gi, '');
  name = name.replace(/\b(?:eau\s+de\s+(?:parfum|toilette|cologne)|edp|edt|edc|extrait(?:\s+de\s+parfum)?|parfum)\b/gi, '')
    .replace(/\b(?:(?:para|de)\s+)?(?:hombre|mujer|unisex|masculino|femenino)\b/gi, '')
    .replace(/[|·–—]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '');
  const concentration = concentrationOf(product);
  const volume = volumeOf(product);
  const unit = [concentration && ({ edp: 'EDP', edt: 'EDT', edc: 'EDC', parfum: 'Parfum', extrait: 'Extrait' })[concentration],
    !set && volume && `${volume} ml`].filter(Boolean).join(' ');
  return [neatCase([brand, name].filter(Boolean).join(' ')), unit].filter(Boolean).join(' · ');
}

function savingsText(item) {
  // Las bajas históricas ya traen su propio precio de referencia.
  const deal = item.savings !== undefined || item.pct !== undefined ? item : savingsForOffers(item.prices);
  if (deal && deal.minPrice !== item.minPrice) return 'Sin ahorro comparable';
  const savings = Math.max(0, deal?.savings ?? (deal ? deal.maxPrice - deal.minPrice : 0));
  const pct = deal?.savingsPct ?? (deal?.maxPrice > 0 ? Math.round(savings / deal.maxPrice * 100) : 0);
  return savings > 0 ? `Ahorras ${money(savings)} · -${pct}%` : 'Sin ahorro comparable';
}

function productText(item) {
  const { product, prices = [], minPrice } = item;
  const best = prices.find(p => p.available && p.price === minPrice) || prices.find(p => p.price === minPrice);
  return `<b>${label(productName(product))}</b>\n`
    + `${money(minPrice)}${best ? ` en ${label(best.storeName)}` : ''}${product.available === false ? ' (sin stock)' : ''}\n`
    + `${savingsText(item)} · ${prices.length} tiendas`;
}

function productMessage(item) {
  if (item.kind === 'inventory') return inventoryMessage(item);
  const url = detailUrl(item.product.id);
  const link = `<a href="${escapeHtml(url)}">Ver →</a>`;
  const prices = [...(item.prices || [])].filter(p => !/mercado\s*libre/i.test(p.storeName))
    .sort((a, b) => Number(b.available) - Number(a.available) || a.price - b.price);
  const rows = [`🛒 Mercado Libre: Ver precio · ${link}`, ...prices.map(p =>
    `🏪 ${label(p.storeName)}: ${money(p.price)}${p.available ? '' : ' (sin stock)'} · ${link}`)];
  return { text: `🔎 Resultado de tu búsqueda\n\n${productText(item)}\n\n${rows.join('\n')}`,
    link_preview_options: { url, prefer_large_media: true, show_above_text: false },
    reply_markup: { inline_keyboard: [[{ text: 'Ver en FullFragance', url }]] } };
}

function inventoryMessage(item) {
  const url = storeUrl(item.productUrl, item.product.source);
  const normal = item.listPrice > 0 ? `${item.listPriceVerified ? 'Normal' : 'Referencia sin verificar'}: ${money(item.listPrice)}` : 'Normal: no informado';
  const discount = item.listPriceVerified && item.listPrice > item.minPrice
    ? ` · -${Math.floor((1 - item.minPrice / item.listPrice) * 100)}% anunciado` : '';
  const condition = item.priceCondition === 'card_only' ? '\nPrecio exclusivo con tarjeta'
    : item.priceCondition === 'unknown' ? '\nCondición de pago no informada' : '';
  return { text: `🔎 Resultado de tu búsqueda\n\n<b>${label(productName(item.product))}</b>\n`
    + `${money(item.minPrice)} en ${label(item.storeName)}${item.product.available === false ? ' (sin stock)' : ''}\n${normal}${discount}${condition}\n\n${item.product.available === false ? 'Resultado de una tienda' : 'Disponible en una tienda'}`,
    ...(url ? { reply_markup: { inline_keyboard: [[{ text: `Ver en ${String(item.storeName).slice(0, 40)}`, url }]] } } : {}),
  };
}

function offerCaption(item, index) {
  return `${index + 1}. ${productText(item)}\n<a href="${escapeHtml(detailUrl(item.product.id))}">Ver en FullFragance →</a>\n\nBusca tu perfume con @FullFraganceBot`;
}

function offersMessage(items, title = '🔥 Las mejores ofertas de hoy') {
  const lines = items.slice(0, 10).map((item, i) => `${i + 1}. <b>${label(productName(item.product))}</b>\n`
    + `${money(item.minPrice)}\n${savingsText(item)}\n`
    + `<a href="${escapeHtml(detailUrl(item.product.id))}">Ver en FullFragance</a>`);
  return { text: `<b>${escapeHtml(title)}</b>\n\n${lines.join('\n\n') || 'Todavía no hay ofertas disponibles. Vuelve a intentarlo más tarde.'}\n\nBusca tu perfume con @FullFraganceBot` };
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
    const message = update?.message || update?.channel_post;
    if (!message || typeof message.text !== 'string' || !Number.isSafeInteger(message.chat?.id)) return;
    const privateChat = message.chat.type === 'private';
    if (!['private', 'group', 'supergroup', 'channel'].includes(message.chat.type)) return;
    const botReply = message.reply_to_message?.from?.is_bot
      && message.reply_to_message.from.username?.toLowerCase() === 'fullfragancebot';
    if (!privateChat && !message.text.trim().startsWith('/') && !botReply) return;
    const { command, query } = parseCommand(message.text);
    if (command === 'ignore') return;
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
    if (command === 'start' || command === 'ayuda') return send({ text: HELP });
    if (command === 'buscar' || command === 'precio') {
      if (!query) return send({ text: `Escribe /${command} y el nombre del perfume. Por ejemplo: /${command} Yara` });
      // Algunos destinos no admiten acciones; la búsqueda debe continuar.
      await api('sendChatAction', { chat_id: message.chat.id, action: 'typing' }).catch(() => {});
      await send({ text: `🔍 Buscando ${escapeHtml(query)} en todas las tiendas…` });
      const items = await catalog.search(query, command === 'precio' ? 1 : 5, { utmSource: 'telegram', utmMedium: 'bot' });
      if (!items.length) return send({ text: `No encontré “${escapeHtml(query)}”. Revisa la ortografía o <a href="https://fullfragance.cl/dashboard?q=${escapeHtml(encodeURIComponent(query))}">busca en FullFragance</a>.` });
      for (const item of items) {
        const payload = productMessage(item);
        const photo = item.kind === 'inventory' && photoUrl(item.product.imageUrl);
        if (photo) {
          try { await api('sendPhoto', { chat_id: message.chat.id, parse_mode: 'HTML', photo,
            caption: payload.text, reply_markup: payload.reply_markup }); }
          catch { await send(payload); }
        } else await send(payload);
      }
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

module.exports = { COMMANDS, validSecret, parseCommand, escapeHtml, money, detailUrl, storeUrl, productName, productText, productMessage, offersMessage, offerCaption, createTelegramApi, createBot };
