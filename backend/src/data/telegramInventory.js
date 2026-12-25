const { query } = require('./pgDatabase');
const { normalize } = require('../models/productMatcher');

async function searchInventory(text, limit = 5) {
  const terms = [...new Set(normalize(String(text || '').slice(0, 200)).split(' ').filter(Boolean))].slice(0, 8);
  if (!terms.length) return [];
  limit = Math.max(1, Math.min(20, Number.parseInt(limit, 10) || 5));
  const result = await query(`SELECT i.source,i.sku,i.brand,i.name,i.presentation,i.image_url,
    i.product_url,i.price,i.list_price,i.list_price_verified,i.price_condition,i.available
    FROM own_perfume_inventory i WHERE ${terms.map((_, n) => `i.search_name LIKE $${n + 1}`).join(' AND ')}
      AND i.price>0
      AND NOT EXISTS (SELECT 1 FROM scraped_products p WHERE p.source=i.source AND p.sku=i.sku)
    ORDER BY i.available DESC,i.price,i.source,i.sku LIMIT $${terms.length + 1}`, [...terms.map(t => `%${t}%`), limit]);
  return result.rows;
}

module.exports = { searchInventory };
