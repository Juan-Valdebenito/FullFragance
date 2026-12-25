const test = require('node:test');
const assert = require('node:assert/strict');
const repository = require('../src/models/catalogRepository');
const { savingsForOffers, getBestDeals } = require('../src/models/bestDeals');
const offers = prices => prices.map((price, index) => ({ source: String(index), price, available: true }));

test('ahorro conservador, stock, precios atípicos y una oferta por tienda', () => {
  assert.deepEqual(savingsForOffers(offers([84900, 96900, 315000])), {
    minPrice: 84900, maxPrice: 96900, savings: 12000, savingsPct: 12,
  });
  assert.equal(savingsForOffers(offers([84900, 315000])), null);
  assert.equal(savingsForOffers(offers([10000, 25001])), null);
  assert.equal(savingsForOffers(offers([10000, 25000])).savings, 15000);
  assert.equal(savingsForOffers(offers([10000, 20000, 900000, 9999999])).maxPrice, 20000);
  assert.equal(savingsForOffers([...offers([10000, 12000, 15000, 30000]), { source: 'expensive', price: 500000, available: false }]).savings, 2000);
  assert.equal(savingsForOffers([{ source: 'same', price: 10000, available: true }, { source: 'same', price: 12000, available: true }]), null);
  assert.equal(savingsForOffers(offers([10000, 10000, 20000])).savings, 0);
  assert.equal(savingsForOffers(offers([0, Infinity, -1])), null);
});

test('mantiene la forma pública, ordena y ofrece alternativa sin ahorros inventados', async t => {
  const original = repository.getProducts;
  t.after(() => { repository.getProducts = original; });
  const product = (id, prices) => ({ id, available: true, basePrice: prices[0], offers: offers(prices) });
  repository.getProducts = async () => [product('placeholder', [84900, 315000]), product('real', [84900, 96900, 315000])];
  const [deal] = await getBestDeals();
  assert.equal(deal.product.id, 'real');
  assert.deepEqual(Object.keys(deal).sort(), ['product', 'minPrice', 'maxPrice', 'savings', 'savingsPct'].sort());
  assert.equal(deal.savings, deal.maxPrice - deal.minPrice);
  repository.getProducts = async () => [product('placeholder', [84900, 315000])];
  const [fallback] = await getBestDeals();
  assert.equal(fallback.savings, 0);
  assert.equal(fallback.maxPrice, fallback.minPrice);
});
