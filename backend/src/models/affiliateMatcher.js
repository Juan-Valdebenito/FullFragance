const matcher = require("./productMatcher");

function categoryOf(name) {
  if (/body mist|fragancia corporal/i.test(name)) return "body mist";
  if (matcher.isSet({ name }) || /\bpiezas\b|\d+\s*x\s*\d+\s*ml|\+/.test(name)) return "set";
  return "perfume";
}

function signatureFor(product) {
  // En sets el catálogo suele repetir el volumen principal en unit. No es
  // otro frasco: la composición declarada en el nombre tiene prioridad.
  const candidate = categoryOf(product.name) === "set" && matcher.extractVolumes(product.name).length
    ? { ...product, unit: null, presentation: null, size: null } : product;
  return matcher.productSignature({ ...candidate, source: product.source || "catalog" });
}

function indexProducts(products) {
  const index = new Map();
  for (const product of products) {
    const signature = signatureFor(product);
    const bucket = index.get(signature.brand) || [];
    bucket.push({ product, signature });
    index.set(signature.brand, bucket);
  }
  return index;
}

function candidatesFor(entry, products) {
  const input = { name: entry.name, source: "mercado-libre-affiliate" };
  const signature = matcher.productSignature(input);
  // Un tamaño omitido nunca autoriza elegir entre varias presentaciones.
  if (!signature.brand || !signature.volume) return [];
  const candidates = products instanceof Map ? products.get(signature.brand) || [] :
    products.map(product => ({ product, signature: signatureFor(product) }));
  return candidates.filter(({ product, signature: other }) => {
    if (!other.volume || categoryOf(product.name) !== entry.category) return false;
    if (!matcher.samePerfumeSignatures(signature, other)) return false;
    // Afiliados: identidad exacta, aun cuando el merge normal tolere similitud.
    // También protege sets y mists de coincidencias parciales.
    return matcher.tokenSetScore(signature.tokenSet, other.tokenSet) === 1;
  }).map(({ product }) => product);
}

function matchEntry(entry, products) {
  const candidates = candidatesFor(entry, products);
  return {
    name: entry.name,
    status: candidates.length === 1 ? "matched" : candidates.length ? "ambiguous" : "unmatched",
    productId: candidates.length === 1 ? candidates[0].id : null,
    candidates: candidates.map(({ id, name, brand, unit }) => ({ id, name, brand, unit })),
  };
}

module.exports = { categoryOf, candidatesFor, matchEntry, indexProducts };
