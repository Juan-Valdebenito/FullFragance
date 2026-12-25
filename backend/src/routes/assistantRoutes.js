const { Router } = require('express');
const { search } = require('../services/telegramCatalog');
const { productName } = require('../services/telegram');
const { normalize } = require('../models/productMatcher');
const router = Router();

// Mounted with the normal /api routes, after the public rate limiter.
router.get('/search', async (req, res, next) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (q.length < 2 || q.length > 200 || normalize(q).length < 2) {
    return res.status(400).json({ error: 'q debe tener entre 2 y 200 caracteres de búsqueda.' });
  }
  if (req.query.limit !== undefined && (typeof req.query.limit !== 'string' || !/^\d+$/.test(req.query.limit) || Number(req.query.limit) < 1)) {
    return res.status(400).json({ error: 'limit debe ser un entero positivo.' });
  }
  const limit = Math.min(10, Number(req.query.limit) || 5);
  try {
    const items = await search(q, limit, { utmSource: 'fullfragance', utmMedium: 'nichobot' });
    res.json(items.map(item => item.kind !== 'inventory' ? { ...item, type: 'catalog' } : {
      type: 'store', name: productName(item.product), brand: item.product.brand,
      store: item.storeName, price: item.minPrice, list_price: item.listPrice,
      discount_pct: item.listPriceVerified && item.listPrice > item.minPrice
        ? Math.floor((1 - item.minPrice / item.listPrice) * 100) : null,
      image_url: item.product.imageUrl, product_url: item.productUrl,
      price_condition: item.priceCondition, list_price_verified: item.listPriceVerified,
      available: item.product.available,
    }));
  } catch (error) { next(error); }
});

module.exports = router;
