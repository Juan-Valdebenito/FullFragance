/* eslint-disable @typescript-eslint/no-require-imports */
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const loadSource = require('./load-source.cjs');
const { savingsForOffers } = require('../../backend/src/models/bestDeals');

test('Ofertas de hoy renders conservative API savings and comparison price', () => {
  const deal = savingsForOffers([84900, 96900, 315000].map((price, index) => ({ source: String(index), price, available: true })));
  const product = { id: 'khamrah', name: 'Khamrah', brand: 'Lattafa', unit: 'EDP 100 ml', notes: [] };
  const { ProductRail } = loadSource(path.resolve(__dirname, '../src/features/catalog/components/ProductRail.tsx'));
  const html = renderToStaticMarkup(React.createElement(ProductRail, {
    id: 'deals-title', title: 'Ofertas de hoy', href: '/dashboard?sort=savings', linkLabel: 'Ver todas', emptyText: '',
    items: [{ product, price: deal.minPrice, oldPrice: deal.maxPrice, savingsPct: deal.savingsPct, stores: 3 }],
  }));
  assert.match(html, /Ofertas de hoy/);
  assert.match(html, /\$84\.900/);
  assert.match(html, /<s>\$96\.900<\/s>/);
  assert.match(html, /−12%/);
  assert.match(html, /href="\/perfumes\/khamrah"/);
  assert.doesNotMatch(html, /315\.000/);
});
