const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { parseCommand, escapeHtml, validSecret, createBot, createTelegramApi, productName, productMessage, offersMessage } = require('../src/services/telegram');
const { createDaily, santiagoDay, claimDay } = require('../src/services/telegramDaily');
const { createTelegramRouter } = require('../src/routes/telegramRoutes');
const { register } = require('../scripts/telegram-set-webhook');

const item = { product: { id: 'yara-100', name: 'Yara <Rose> & "Pink"', brand: 'Lattafa', unit: 'EDP 100 ml' }, minPrice: 24990, maxPrice: 39990,
  prices: [{ storeName: 'Silk', price: 39990, available: true }, { storeName: 'Alisha & Co', price: 24990, available: true }] };

test('catalog names remove store prefixes, brand duplicates, presentation repeats and casing noise', () => {
  for (const gender of ['Unisex', 'Hombre', 'Mujer']) {
    assert.equal(productName({ brand: 'Lattafa', name: `Perfume ${gender} LATTAFA KHAMRAH EAU DE PARFUM 100ML 100 ml`, unit: 'EDP 100 ml' }), 'Lattafa Khamrah · EDP 100 ml');
  }
  assert.equal(productName({ brand: 'Dior', name: 'DIOR HOMME EDT 100ML', unit: '100ml' }), 'Dior Homme · EDT 100 ml');
  assert.equal(productName({ brand: 'Acqua Di Parma', name: 'Acqua Di Parma Perfume Unisex Magnolia Infinita Edp 100 Ml' }), 'Acqua Di Parma Magnolia Infinita · EDP 100 ml');
  assert.equal(productName({ brand: 'Lattafa', name: 'YARA', unit: '100 ml' }), 'Lattafa Yara · 100 ml');
  assert.match(productName({ brand: 'Dior', name: 'Set Sauvage EDP 100 ml + 10 ml' }), /100 Ml \+ 10 Ml/);
});

test('all product messages show conservative amount and percentage rather than max store spread', () => {
  const realistic = { ...item, prices: [...item.prices, { storeName: 'Placeholder', price: 315000, available: true }], maxPrice: 315000 };
  assert.match(productMessage(realistic).text, /Ahorras \$15\.000 · -38%/);
  assert.match(offersMessage([realistic]).text, /1\. <b>Lattafa Yara/);
  assert.match(offersMessage([realistic]).text, /Busca tu perfume con @FullFraganceBot$/);
  assert.doesNotMatch(offersMessage([realistic]).text, /290\.010/);
  const outlier = { ...item, minPrice: 1, prices: [1, 24990, 39990].map((price, i) => ({ storeName: String(i), price, available: true })) };
  assert.match(productMessage(outlier).text, /Sin ahorro comparable/);
});

test('buscar, precio, top and nuevas share clean names', async () => {
  const dirty = { ...item, product: { ...item.product, brand: 'Lattafa', name: 'Perfume Unisex LATTAFA KHAMRAH EDP 100ML 100 ml' } };
  const sent = [];
  const bot = createBot({ api: async (method, body) => { if (method === 'sendMessage' && !body.text.startsWith('🔍')) sent.push(body); }, catalog: {
    search: async () => [dirty], top: async () => [dirty], drops: async () => [{ ...dirty, pct: 0.375 }],
  } });
  for (const [i, text] of ['/buscar Khamrah', '/precio Khamrah', '/top', '/nuevas'].entries()) {
    await bot({ update_id: i, message: { chat: { id: 1, type: 'private' }, text } });
  }
  assert.equal(sent.length, 4);
  for (const message of sent) {
    assert.match(message.text, /<b>Lattafa Khamrah · EDP 100 ml<\/b>/);
    assert.doesNotMatch(message.text, /Perfume Unisex/);
  }
  assert.match(sent[3].text, /Ahorras \$15\.000 · -38%/);
});

test('channel posts, group commands and replies search with progress; unrelated chatter stays silent', async () => {
  const calls = [];
  const bot = createBot({ api: async (method, body) => calls.push([method, body]), catalog: { search: async () => [item] } });
  let id = 0;
  const send = (type, text, extra = {}) => bot({ update_id: ++id, [type === 'channel' ? 'channel_post' : 'message']: {
    chat: { id: -100, type }, text, ...extra,
  } });
  for (const type of ['group', 'supergroup', 'channel']) {
    await send(type, 'Yara');
    await send(type, '/buscar@OtherBot Yara');
  }
  assert.equal(calls.length, 0);
  for (const type of ['group', 'supergroup', 'channel']) await send(type, '/buscar@FullFraganceBot Yara');
  await send('group', 'Yara', { reply_to_message: { from: { is_bot: true, username: 'FullFraganceBot' } } });
  assert.equal(calls.length, 12);
  for (let i = 0; i < calls.length; i += 3) {
    assert.deepEqual(calls[i], ['sendChatAction', { chat_id: -100, action: 'typing' }]);
    assert.match(calls[i + 1][1].text, /🔍 Buscando Yara en todas las tiendas…/);
    assert.match(calls[i + 2][1].text, /Mercado Libre: Ver precio/);
  }
  // Per-chat budget counts queries, not individual progress/results/API calls.
  for (let i = 0; i < 10; i++) await send('supergroup', '/buscar Yara');
  assert.equal(calls.length, 30);
});

test('daily sends header then up to ten spaced photo offers with bounded captions and text without image', async () => {
  const calls = [];
  const pauses = [];
  const pictured = { ...item, product: { ...item.product, imageUrl: 'https://example.test/yara.jpg' } };
  const run = items => createDaily({ enabled: true, channel: '@test', claim: async () => true, top: async () => items,
    pause: async ms => pauses.push(ms), api: async (method, body) => { calls.push([method, body]); return { message_id: calls.length }; } })();
  await run(Array.from({ length: 11 }, (_, i) => i === 0 ? item : pictured));
  assert.equal(calls.length, 11);
  assert.match(calls[0][1].text, /se encontraron 10 ofertas hoy/);
  assert.equal(calls[1][0], 'sendMessage');
  assert.ok(calls.slice(2).every(([method, body]) => method === 'sendPhoto' && body.caption.length < 1024));
  assert.match(calls[2][1].caption, /2\. <b>Lattafa Yara/);
  assert.match(calls[2][1].caption, /Ahorras \$15\.000 · -38%/);
  assert.ok(pauses.length === 10 && pauses.every(ms => ms >= 3100));
});

test('partial daily failure keeps claim and does not duplicate header or photos', async () => {
  let claimed = false;
  const calls = [];
  const daily = createDaily({ enabled: true, channel: '@test', pause: async () => {}, claim: async () => { if (claimed) return false; claimed = true; return true; },
    top: async () => [item], api: async method => { calls.push(method); if (calls.length === 2) throw new Error('timeout'); return { message_id: 1 }; } });
  await assert.rejects(daily(), /timeout/);
  assert.equal((await daily()).status, 'already_claimed');
  assert.deepEqual(calls, ['sendMessage', 'sendMessage']);
});

test('parse commands, bot suffix, plain text, empty query and malformed input', () => {
  assert.deepEqual(parseCommand(' /buscar@FullFraganceBot Yara  '), { command: 'buscar', query: 'Yara' });
  assert.deepEqual(parseCommand('Yara'), { command: 'buscar', query: 'Yara' });
  assert.deepEqual(parseCommand('/PRECIO'), { command: 'precio', query: '' });
  assert.equal(parseCommand('/top@anotherbot').command, 'ignore');
  assert.equal(parseCommand('/???').command, 'ayuda');
  assert.equal(parseCommand(null).query, '');
});

test('secret rejects missing, wrong and oversized values and accepts a match', () => {
  assert.equal(validSecret('correct', 'correct'), true);
  for (const value of [undefined, '', 'wrong', 'correct ', 'x'.repeat(513)]) assert.equal(validSecret(value, 'correct'), false);
  assert.equal(validSecret('', ''), false);
  assert.equal(validSecret('correct', undefined), false);
});

test('HTML formatting escapes data, sorts prices, and only links to FullFragance', () => {
  assert.equal(escapeHtml('<>&"\''), '&lt;&gt;&amp;&quot;&#39;');
  const result = productMessage(item, true);
  assert.match(result.text, /Yara &lt;Rose&gt; &amp; &quot;Pink&quot;/);
  assert.match(result.text, /\$24\.990 en Alisha &amp; Co/);
  assert.match(result.text, /Ahorras \$15\.000.*2 tiendas/);
  assert.ok(result.text.lastIndexOf('Alisha') < result.text.lastIndexOf('Silk'));
  assert.ok(result.text.indexOf('Mercado Libre') < result.text.lastIndexOf('Alisha'));
  assert.equal(result.link_preview_options.prefer_large_media, true);
  assert.equal(result.link_preview_options.show_above_text, false);
  assert.equal(result.reply_markup.inline_keyboard[0][0].url, 'https://fullfragance.cl/perfumes/yara-100?utm_source=telegram&utm_medium=bot');
  const top = offersMessage(Array.from({ length: 11 }, () => item));
  assert.equal((top.text.match(/<a /g) || []).length, 10);
  assert.ok(!top.text.includes('11.'));
});

test('bot commands use existing catalog, cap search, escape not found and fall back from nuevas', async () => {
  const sent = [];
  const searches = [];
  const bot = createBot({ api: async (method, body) => { if (method === 'sendMessage' && !body.text.startsWith('🔍')) sent.push({ method, ...body }); }, catalog: {
    search: async (q, count) => { searches.push([q, count]); return q === '<none>' ? [] : [item]; },
    top: async () => [item], drops: async () => [], stores: async () => [['Alisha & Co', 12]],
  } });
  let id = 0;
  const send = text => bot({ update_id: ++id, message: { chat: { id: 10, type: 'private' }, text } });
  await send('/start'); await send('Yara'); await send('/precio Yara'); await send('/buscar <none>');
  await send('/top'); await send('/nuevas'); await send('/tiendas'); await send('/buscar');
  assert.deepEqual(searches, [['Yara', 5], ['Yara', 1], ['<none>', 5]]);
  assert.match(sent[3].text, /&lt;none&gt;/);
  assert.match(sent[3].text, /dashboard\?q=%3Cnone%3E/);
  assert.match(sent[5].text, /Sin bajas comparables/);
  assert.match(sent[6].text, /Alisha &amp; Co: 12 perfumes/);
  assert.match(sent[7].text, /Escribe \/buscar/);
  assert.ok(sent.every(p => p.parse_mode === 'HTML'));
});

test('per chat limit and update deduplication do not block another chat', async () => {
  let count = 0;
  const bot = createBot({ api: async () => { count++; }, catalog: {} });
  for (let i = 0; i < 15; i++) await bot({ update_id: i, message: { chat: { id: 1, type: 'private' }, text: '/ayuda' } });
  assert.equal(count, 10);
  await bot({ update_id: 1, message: { chat: { id: 1, type: 'private' }, text: '/ayuda' } });
  await bot({ update_id: 20, message: { chat: { id: 2, type: 'private' }, text: '/ayuda' } });
  await bot({ update_id: 21, message: { chat: { id: 2, type: 'group' }, text: '/ayuda' } });
  assert.equal(count, 12);
});

test('API transport is mocked and sanitizes errors containing the token', async () => {
  const requests = [];
  const api = createTelegramApi({ token: 'test-token', fetchImpl: async (url, options) => {
    requests.push([url, JSON.parse(options.body)]);
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 1 } }) };
  } });
  await api('sendMessage', { text: 'test' });
  assert.equal(requests[0][1].text, 'test');
  const failing = createTelegramApi({ token: 'test-token', fetchImpl: async () => { throw new Error('https://api.telegram.org/bottest-token'); } });
  await assert.rejects(failing('sendMessage', {}), error => !error.message.includes('test-token'));
});

test('daily is disabled without channel; persistent claim prevents concurrency, restart, and ambiguous retry duplicates', async () => {
  const keys = new Set();
  const claim = async key => { if (keys.has(key)) return false; keys.add(key); return true; };
  let count = 0;
  const options = { pause: async () => {}, enabled: true, channel: '@test', top: async () => [item], claim, now: () => new Date('2026-12-25T13:00:00Z'), api: async () => { count++; return { message_id: 42 }; } };
  let logged = false;
  assert.equal((await createDaily({ ...options, channel: '', log: () => { logged = true; } })()).status, 'disabled');
  assert.ok(logged);
  const daily = createDaily(options);
  const results = await Promise.all([daily(), daily()]);
  assert.deepEqual(results.map(r => r.status).sort(), ['already_claimed', 'posted']);
  assert.equal((await createDaily(options)()).status, 'already_claimed');
  assert.equal(count, 2);
  const tomorrow = { ...options, now: () => new Date('2026-12-26T13:00:00Z'), api: async () => { count++; throw new Error('timeout'); } };
  await assert.rejects(createDaily(tomorrow)());
  assert.equal((await createDaily(tomorrow)()).status, 'already_claimed');
  assert.equal(count, 3);
  assert.equal(santiagoDay(new Date('2026-12-25T01:00:00Z')), '2026-12-24');
  assert.equal(santiagoDay(new Date('2026-07-25T03:00:00Z')), '2026-07-24');
});

test('real database claim SQL uses a durable unique key (memory fallback)', async () => {
  // The test suite runs against the local memory fallback, never production.
  const key = `telegram:test:${require('node:crypto').randomUUID()}`;
  assert.equal(await claimDay(key), true);
  assert.equal(await claimDay(key), false);
});

test('webhook authenticates, acknowledges without awaiting work, and never uses public IP budget', async t => {
  let resolveBot;
  const app = express();
  app.use(express.json());
  app.use('/api/telegram', createTelegramRouter({ secret: 'test', enabled: true, bot: () => new Promise(resolve => { resolveBot = resolve; }), daily: async () => ({ status: 'disabled' }) }));
  let publicRequests = 0;
  app.use('/api', (_req, res) => { publicRequests++; res.sendStatus(429); });
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/telegram`;
  assert.equal((await fetch(`${url}/webhook`, { method: 'POST' })).status, 401);
  const headers = { 'X-Telegram-Bot-Api-Secret-Token': 'test', 'Content-Type': 'application/json' };
  assert.equal((await fetch(`${url}/webhook`, { method: 'POST', headers, body: '{}' })).status, 200);
  await new Promise(resolve => setImmediate(resolve));
  resolveBot();
  assert.equal((await fetch(`${url}/daily`, { method: 'POST' })).status, 401);
  assert.equal((await fetch(`${url}/daily`, { method: 'POST', headers })).status, 200);
  assert.equal(publicRequests, 0);
});

test('registration calls setWebhook and setMyCommands without real API', async () => {
  const calls = [];
  await register({ env: { BACKEND_PUBLIC_URL: 'https://backend.example', TELEGRAM_BOT_TOKEN: 'test', TELEGRAM_WEBHOOK_SECRET: 'test-secret' }, api: async (method, payload) => { calls.push([method, payload]); } });
  assert.deepEqual(calls[0], ['setWebhook', { url: 'https://backend.example/api/telegram/webhook', secret_token: 'test-secret', allowed_updates: ['message', 'channel_post'] }]);
  assert.equal(calls[1][0], 'setMyCommands');
  assert.ok(calls[1][1].commands.some(c => c.command === 'nuevas'));
  await assert.rejects(register({ env: {}, api: async () => assert.fail('must not call API') }));
});

test('snapshot drops compare the same offer, reject stale prices and rank largest falls', () => {
  const { computeSnapshotDrops } = require('../src/services/telegramCatalog');
  const products = [
    { id: 'a', available: true, offers: [{ source: 'paris-cl', sku: '1', available: true, price: 30000 }] },
    { id: 'b', available: true, offers: [{ source: 'ripley-cl', sku: '2', available: true, price: 10000 }] },
    { id: 'stale', available: true, offers: [{ source: 'paris-cl', sku: '3', available: true, price: 25000 }] },
    { id: 'mock', available: true, priceIsMock: true, offers: [{ source: 'paris-cl', sku: '4', available: true, price: 10000 }] },
  ];
  const rows = [
    { source: 'paris-cl', sku: '1', price: 30000, previous_price: 40000 },
    { source: 'ripley-cl', sku: '2', price: 10000, previous_price: 30000 },
    { source: 'paris-cl', sku: '3', price: 20000, previous_price: 40000 },
    { source: 'paris-cl', sku: '4', price: 10000, previous_price: 40000 },
  ];
  assert.deepEqual(computeSnapshotDrops(products, rows).map(p => [p.product.id, p.maxPrice - p.minPrice]), [['b', 20000], ['a', 10000]]);
  assert.deepEqual(computeSnapshotDrops(products, []), []);
});

test('production app mounts disabled Telegram before its public limiter', async t => {
  const oldSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  const oldToken = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_WEBHOOK_SECRET = 'local-test';
  delete process.env.TELEGRAM_BOT_TOKEN;
  t.after(() => {
    if (oldSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET; else process.env.TELEGRAM_WEBHOOK_SECRET = oldSecret;
    if (oldToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN; else process.env.TELEGRAM_BOT_TOKEN = oldToken;
  });
  delete require.cache[require.resolve('../src/app')];
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  for (let i = 0; i < 3; i++) {
    const response = await fetch(`${base}/telegram/webhook`, { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': 'local-test' } });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('ratelimit-remaining'), null);
  }
  assert.equal((await fetch(`${base}/not-a-route`)).headers.get('ratelimit-remaining'), '599');
});
