const test = require('node:test');
const assert = require('node:assert/strict');
const { eligibility, normalizePrices } = require('../src/models/ownOffers');
const perfume = { source: 'silk-cl', sku: '1', name: 'Dior Sauvage EDP 100 ml', currency: 'CLP', price: 40000, available: true, raw: { compareAtPrice: 100000 } };

test('normalizes list reference for every store without trusting badges or Preunic card semantics', () => {
  for (const source of ['alisha-cl','silk-cl','elite-cl','leparis-cl','dreams-cl','cosmetic-cl','avinari-cl','lodoro-cl']) {
    const p = normalizePrices({ ...perfume, source });
    assert.equal(p.list_price, 100000, source);
    assert.equal(p.list_price_verified, true);
  }
  for (const source of ['abc-cl','hites-cl','ripley-cl']) {
    assert.equal(normalizePrices({ ...perfume, source, raw: { normalPrice: 100000, discount: '99%' } }).list_price, 100000);
  }
  assert.equal(normalizePrices({ ...perfume, source: 'paris-cl', raw: { regularPrice: 100000 } }).list_price, 100000);
  const preunic = normalizePrices({ ...perfume, source: 'preunic-cl', raw: { cardPrice: 100000 } });
  assert.equal(preunic.list_price, 100000);
  assert.equal(preunic.list_price_verified, false);
  assert.equal(normalizePrices({ ...perfume, raw: { compareAtPrice: 100000, referenceScope: 'product_fallback' } }).list_price_verified, false);
  const falabella = normalizePrices({ ...perfume, source: 'falabella-cl', raw: { prices: [
    { type: 'normalPrice', crossed: true, price: ['100.000'] },
    { type: 'cmrPrice', crossed: false, price: ['40.000'] },
  ] } });
  assert.equal(falabella.list_price, 100000);
  assert.equal(falabella.price_condition, 'card_only');
  assert.equal(normalizePrices({ ...perfume, raw: { discount: '90%' } }).list_price, null);
});

test('eligibility reuses matcher and excludes commercial formats and non-CLP', () => {
  assert.equal(eligibility(perfume).eligible, true);
  for (const name of ['Set EDP 100 ml', 'Body Mist 100 ml', 'Crema 100 ml', 'Body Splash 100 ml',
    'Loción 100 ml','Locion corporal 100 ml','Desodorante 100 ml','Decant EDP 100 ml','Muestra EDP 100 ml',
    'Mini EDP 30 ml','EDP 20 ml','Tester EDP 100 ml','Refill EDP 100 ml']) {
    assert.equal(eligibility({ ...perfume, name }).eligible, false, name);
  }
  assert.equal(eligibility({ ...perfume, name: 'EDP 30 ml' }).eligible, true);
  assert.deepEqual(eligibility({ ...perfume, name: 'Tester EDP 100 ml' }).flags, ['tester']);
  assert.equal(eligibility({ ...perfume, currency: 'USD' }).eligible, false);
});
