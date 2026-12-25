const test = require('node:test');
const assert = require('node:assert/strict');
function stub(file, exports) { const id = require.resolve(file); require.cache[id] = { id, filename: id, loaded: true, exports }; }
let matched = [];
let rows = [];
let inventoryCalls = 0;
stub('../src/models/catalogSearch', { searchCatalog: async () => ({ items: matched }) });
stub('../src/data/telegramInventory', { searchInventory: async (_q, limit) => { assert.equal(limit,20); inventoryCalls++; return rows; } });
const { search } = require('../src/services/telegramCatalog');
const { createBot, productMessage, storeUrl } = require('../src/services/telegram');
const comparison = { product: { id: 'lattafa-yara-100', name: 'Perfume Lattafa Yara EDP 100 ml', brand: 'Lattafa', unit: '100 ml' },
  minPrice: 24990, prices: [{ storeName: 'Silk', price: 24990, available: true }, { storeName: 'Alisha', price: 39990, available: true }] };
const single = { source: 'alisha-cl', sku: 'eclaire-100', brand: 'Lattafa', name: 'Perfume LATTAFA ECLAIRE EDP 100ML',
  presentation: '100 ml', available: true, price: 29990, list_price: 59990, list_price_verified: true,
  price_condition: 'internet', product_url: 'https://alishaperfumes.cl/products/eclaire-100', image_url: 'https://alishaperfumes.cl/eclaire.jpg' };

test('mixed search keeps matched first, dedupes equivalent inventory and bounds results', async () => {
  matched = [comparison];
  rows = [{ ...single, name: comparison.product.name, sku: 'yara' }, single];
  const result = await search('Lattafa', 5);
  assert.equal(result.length, 2);
  assert.equal(result[0], comparison);
  assert.equal(result[1].kind, 'inventory');
  assert.equal(result[1].product.sku, 'eclaire-100');
  const before = inventoryCalls;
  assert.equal((await search('Lattafa', 1))[0], comparison);
  assert.equal(inventoryCalls, before);
  matched = [];
  assert.equal((await search('Eclaire', 1))[0].kind, 'inventory');
});

test('single messages show cleaned name, own discount and safe direct destination', async () => {
  matched = [];
  rows = [single];
  const [item] = await search('Eclaire', 1);
  const message = productMessage(item);
  assert.match(message.text, /<b>Lattafa Eclaire · EDP 100 ml<\/b>/);
  assert.match(message.text, /\$29\.990 en Alisha Perfumes/);
  assert.match(message.text, /Normal: \$59\.990 · -50% anunciado/);
  assert.doesNotMatch(message.text, /fullfragance|Mercado Libre/i);
  assert.equal(message.reply_markup.inline_keyboard[0][0].url, `${single.product_url}?utm_source=telegram&utm_medium=bot`);
  assert.match(productMessage({ ...item, listPriceVerified: false }).text, /Referencia sin verificar/);
  assert.doesNotMatch(productMessage({ ...item, listPriceVerified: false }).text, /%/);
  assert.match(productMessage({ ...item, product: { ...item.product, available: false } }).text, /sin stock/);
  const signed = 'https://alishaperfumes.cl/products/eclaire?signature=abc%2Fdef';
  assert.equal(storeUrl(signed, 'alisha-cl'), signed);
  assert.equal(storeUrl('https://example.com/item', 'alisha-cl'), 'https://example.com/item');
  assert.equal(storeUrl('javascript:alert(1)', 'alisha-cl'), null);
});

test('buscar, precio and free text send single photo; matched messages retain Mercado Libre first', async () => {
  matched = [comparison]; rows = [single];
  const calls = [];
  const bot = createBot({ catalog: { search }, api: async (method,body) => calls.push([method,body]) });
  await bot({ update_id: 1, message: { chat: { id: 1, type: 'private' }, text: '/buscar Lattafa' } });
  const messages = calls.filter(([method]) => ['sendMessage','sendPhoto'].includes(method));
  assert.match(messages[1][1].text, /fullfragance\.cl/);
  assert.ok(messages[1][1].text.indexOf('Mercado Libre') < messages[1][1].text.lastIndexOf('Alisha'));
  assert.equal(messages[2][0], 'sendPhoto');
  assert.equal(messages[2][1].photo, single.image_url);
  assert.ok(messages[2][1].caption.length < 1024);
  matched = [];
  for (const [n,text] of ['/precio Eclaire','Eclaire'].entries()) {
    await bot({ update_id: n+2, message: { chat: { id: 1, type: 'private' }, text } });
  }
  assert.equal(calls.filter(([method]) => method==='sendPhoto').length, 3);
  const fallback = [];
  const failing = createBot({ catalog: { search }, api: async (method,body) => {
    if (method === 'sendPhoto') throw new Error('image unavailable');
    fallback.push(body);
  } });
  await failing({ update_id: 9, message: { chat: { id: 2, type: 'private' }, text: '/buscar Eclaire' } });
  assert.match(fallback.at(-1).text, /Lattafa Eclaire/);
});

test('assistant endpoint shares mixed ranking, validates input, caps at ten and uses public limiter', async () => {
  const app = require('../src/app');
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/assistant/search`;
  try {
    matched = [comparison]; rows = [single];
    const response = await fetch(`${url}?q=%20Lattafa%20&limit=5`);
    assert.equal(response.status, 200);
    assert.notEqual(response.headers.get('ratelimit-remaining'), null);
    const result = await response.json();
    assert.deepEqual(result[0], { ...comparison, type: 'catalog' });
    assert.deepEqual(result.map(r => r.type), ['catalog','store']);
    assert.equal(result[1].name, 'Lattafa Eclaire · EDP 100 ml');
    assert.equal(result[1].discount_pct, 50);
    assert.equal(result[1].product_url, `${single.product_url}?utm_source=fullfragance&utm_medium=nichobot`);
    assert.doesNotMatch(result[1].product_url, /telegram/);
    assert.equal((await search('Lattafa', 5))[1].productUrl, `${single.product_url}?utm_source=telegram&utm_medium=bot`);
    const signed = `${single.product_url}?signature=abc%2Fdef`;
    rows = [{ ...single, product_url: signed }];
    assert.equal((await (await fetch(`${url}?q=Lattafa`)).json())[1].product_url, signed);
    for (const query of ['', '?q=x', '?q=%20%20', '?q=x&q=y', '?q=abc&limit=-1','?q=abc&limit=1.5']) {
      assert.equal((await fetch(url + query)).status, 400);
    }
    matched = Array.from({ length: 12 }, () => comparison); rows = [];
    assert.equal((await (await fetch(`${url}?q=Lattafa&limit=99`)).json()).length, 10);
    matched = []; rows = [];
    const empty = await fetch(`${url}?q=nothing`);
    assert.equal(empty.status, 200);
    assert.deepEqual(await empty.json(), []);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
