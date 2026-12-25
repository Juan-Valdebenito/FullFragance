const { productSignature, normalize } = require('./productMatcher');

function amount(value) {
  if (typeof value === 'string') value = value.replace(/[$.\s]/g, '').replace(',', '.');
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Reference provenance is kept even when its semantics cannot be trusted.
function normalizePrices(product) {
  const raw = product.raw || {};
  let list_price = null;
  let price_origin = 'unavailable';
  let price_condition = 'unknown';
  let list_price_verified = false;
  const reference = (value, origin, verified = true) => {
    list_price = amount(value);
    price_origin = origin;
    list_price_verified = Boolean(list_price && verified);
  };
  if (product.source === 'preunic-cl') {
    reference(raw.cardPrice ?? raw.regularPrice, 'preunic.cardPrice:unverified', false);
    price_condition = raw.currentCardOnly ? 'card_only' : 'unknown';
  } else if (product.source === 'falabella-cl') {
    const entries = Array.isArray(raw.prices) ? raw.prices : [];
    const selected = entries.find(e => !e.crossed && amount(e.price?.[0]) === product.price);
    price_condition = selected?.type === 'cmrPrice' ? 'card_only' : selected ? 'internet' : 'unknown';
    const crossed = entries.find(e => e.crossed && e.type !== 'cmrPrice');
    reference(crossed?.price?.[0], `falabella.${crossed?.type || 'missing'}:crossed`);
  } else if (product.source === 'paris-cl') {
    reference(raw.regularPrice, 'paris.regular');
    price_condition = raw.regularPrice ? 'internet' : 'unknown';
  } else if (product.source === 'ripley-cl') {
    reference(raw.normalPrice, 'ripley.Normal');
    price_condition = raw.internetPrice === product.price ? 'internet' : 'unknown';
  } else if (raw.normalPrice != null) {
    reference(raw.normalPrice, `${product.source}.normalPrice`);
    price_condition = 'internet';
  } else if (raw.compareAtPrice != null) {
    reference(raw.compareAtPrice, `${product.source}.${raw.referenceScope || 'variant'}.compareAtPrice`, raw.referenceScope !== 'product_fallback');
    price_condition = 'internet';
  }
  return { list_price, price_origin, price_condition, list_price_verified };
}

function eligibility(product) {
  const sig = productSignature(product);
  const variants = [...(sig?.commercialVariants || [])];
  const flags = variants.filter(v => ['tester', 'probador', 'refill', 'recarga'].includes(v));
  const text = normalize(`${product.name || ''} ${product.presentation || ''}`);
  let reason = null;
  if (product.currency !== 'CLP' || product.raw?.mockPrice) reason = 'currency_or_mock';
  else if (sig?.isSet) reason = 'set';
  else if (sig?.productType || /\b(?:crema|cream|lotion|locion|body splash|body mist|desodorante)\b/.test(text)) reason = 'body_product';
  else if (variants.some(v => ['decant', 'muestra', 'sample'].includes(v))) reason = 'sample';
  else if ((sig?.volume && sig.volume < 30) || /\bmini(?:atura)?s?\b/.test(text)) reason = 'mini';
  else if (flags.length) reason = flags.some(v => ['tester', 'probador'].includes(v)) ? 'tester' : 'refill';
  else if (!product.sku || !product.name) reason = 'identity';
  return { eligible: !reason, reason, flags, volume: sig?.volume || null, concentration: sig?.concentration || null };
}

module.exports = { normalizePrices, eligibility };
