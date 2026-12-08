const test = require('node:test');
const assert = require('node:assert/strict');

const calls = [];
let failure = false;
const dbPath = require.resolve('../src/data/pgDatabase');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: {
  query: async () => { throw new Error('Query outside transaction'); },
  transaction: async fn => {
    calls.push({ sql: 'BEGIN' });
    try {
      await fn(async (sql, params) => {
        calls.push({ sql, params });
        if (failure && sql.includes('price_history')) throw new Error('write failed');
      });
      calls.push({ sql: 'COMMIT' });
    } catch (error) {
      calls.push({ sql: 'ROLLBACK' });
      throw error;
    }
  },
} };
const { replaceProducts } = require('../src/data/catalogDatabase');
const products = Array.from({ length: 501 }, (_, i) => ({
  source: 'silk-cl', sku: String(i), name: `Perfume ${i}`, price: i === 0 ? 0 : 1000,
  url: 'https://example.com', available: true, raw: { mockPrice: i === 1 },
}));

test('bulk replacement keeps every product and eligible price in one transaction', async () => {
  calls.length = 0;
  await replaceProducts('silk-cl', products);
  const catalog = calls.filter(c => c.sql.includes('INSERT INTO scraped_products'));
  const history = calls.filter(c => c.sql.includes('INSERT INTO price_history'));
  assert.deepEqual(catalog.map(c => c.params.length / 14), [250, 250, 1]);
  assert.deepEqual(history.map(c => c.params.length / 7), [248, 250, 1]);
  assert.equal(calls.some(c => c.sql.includes('price_observations')), false);
  assert.deepEqual(catalog.flatMap(c => c.params.filter((_, i) => i % 14 === 1)), products.map(p => p.sku));
  for (const call of [...catalog, ...history]) {
    const placeholders = [...call.sql.matchAll(/\$(\d+)/g)].map(m => Number(m[1]));
    assert.equal(Math.max(...placeholders), call.params.length);
    assert.equal(placeholders.length, call.params.length);
  }
  assert.equal(calls[0].sql, 'BEGIN');
  assert.equal(calls.at(-1).sql, 'COMMIT');
  // One timestamp for the whole sync, so the rows come back ordered by sku.
  const stamps = new Set(catalog.map(c => c.params[13]));
  assert.equal(stamps.size, 1);
  // The snapshot is written in the same transaction and holds exactly the rows
  // the catalog would read back (ORDER BY last_seen_at DESC, sku COLLATE "C").
  const snapshot = calls.find(c => c.sql.includes('INSERT INTO catalog_snapshots'));
  assert.ok(snapshot);
  const rows = JSON.parse(require('zlib').gunzipSync(snapshot.params[1]).toString('utf8'));
  assert.deepEqual(rows.map(r => r.sku), products.map(p => p.sku).sort());
  assert.deepEqual(rows.find(r => r.sku === '249'), {
    source: 'silk-cl', sku: '249', brand: null, name: 'Perfume 249', price: 1000, presentation: null,
    imageUrl: null, available: true, url: 'https://example.com', description: null, raw: {},
  });
  assert.deepEqual(rows.find(r => r.sku === '1').raw, { mockPrice: true });
});

test('history failures propagate through the transaction and prevent commit', async () => {
  calls.length = 0;
  failure = true;
  await assert.rejects(replaceProducts('silk-cl', products), /write failed/);
  assert.equal(calls.at(-1).sql, 'ROLLBACK');
  assert.equal(calls.some(c => c.sql === 'COMMIT'), false);
  failure = false;
});

test('empty replacement and source validation remain supported', async () => {
  calls.length = 0;
  await replaceProducts('silk-cl', []);
  assert.equal(calls.length, 3);
  calls.length = 0;
  await assert.rejects(replaceProducts('abc-cl', products), /fuente/);
  assert.equal(calls.length, 0);
});
