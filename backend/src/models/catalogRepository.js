const { query } = require("../data/pgDatabase");
const catalogDatabase = require("../data/catalogDatabase");
const { normalizeBrand, inferBrandFromName, cleanBrand, decodeEntities, canonicalBrandNames, samePerfumeSignatures, productSignature, tokenScore, isSet } = require("./productMatcher");
const { DEFAULT_DATA } = require("../data/database");
const env = require("../config/env");

// Orden fijo: el merge depende del orden de entrada, así que debe ser el mismo
// que el de la versión que descargaba todas las tiendas en cada reconstrucción.
const CATALOG_SOURCES = ["falabella-cl", "ripley-cl", "alisha-cl", "silk-cl", "elite-cl", "cosmetic-cl", "paris-cl", "abc-cl", "preunic-cl", "lodoro-cl", "leparis-cl", "dreams-cl", "hites-cl", "avinari-cl"];

let cachedProducts = null;
let cachedOlfactoryNotes = null;
let cachedBaseProducts = null;
let cachedChains = null;
// El cómputo del catálogo (merge de miles de productos scrapeados) es pesado.
// Sin esto, cada request concurrente mientras el caché está vacío dispara su
// propio cómputo completo en paralelo, multiplicando la carga de CPU en una
// instancia de un solo núcleo. Todas las llamadas concurrentes comparten la
// misma promesa en curso.
let productsPromise = null;
// Sube en cada invalidación. Una reconstrucción que empezó antes de una
// invalidación no guarda su resultado: así no pisa datos más nuevos.
let catalogGeneration = 0;

// Filas de cada tienda tal como salen de la base (promesa compartida) junto
// con su huella (cantidad|último last_seen_at), tomada antes de descargarlas.
// Cada sincronización sólo cambia una tienda: invalidar sólo esa evita volver
// a descargar las otras ~20.000 filas (~13 MB) por cada tienda sincronizada.
const rowsBySource = new Map();
let lastRevalidation = 0;
let revalidationPromise = null;
let lastBuild = null;

/**
 * Sin argumento invalida todo (incluye notas, perfiles y cadenas). Con una
 * tienda sólo vuelve a descargar esa tienda en la próxima reconstrucción; el
 * merge, que depende de todas, se recalcula igual en memoria.
 */
function invalidateCatalogCache(source) {
  catalogGeneration += 1;
  cachedProducts = null;
  productsPromise = null;
  if (source) {
    rowsBySource.delete(source);
    return;
  }
  rowsBySource.clear();
  cachedOlfactoryNotes = null;
  cachedBaseProducts = null;
  cachedChains = null;
}

async function currentFingerprints() {
  try {
    return await catalogDatabase.listCatalogFingerprints();
  } catch (error) {
    console.warn("[catalog-cache] No se pudo leer la huella del catálogo:", error.message);
    return null;
  }
}

// Si existe un snapshot comprimido con la misma huella que la tienda tiene
// ahora en la base, se usa (~1/5 de los bytes). Si no, se descargan las filas
// y se deja el snapshot listo para el próximo arranque.
async function fetchSourceRows(source, fingerprint, entry = {}) {
  if (fingerprint) {
    try {
      const rows = await catalogDatabase.readCatalogSnapshot(source, fingerprint);
      if (rows) {
        entry.origin = "snapshot";
        entry.count = rows.length;
        return rows;
      }
    } catch (error) {
      console.warn(`[catalog-snapshot] No se pudo leer ${source}:`, error.message);
    }
  }
  const rows = await catalogDatabase.listCatalogProducts(source);
  entry.origin = "rows";
  entry.count = rows.length;
  if (fingerprint) {
    // La huella se tomó antes que las filas: si hubo una escritura entre medio,
    // el snapshot queda con una huella vieja y simplemente no se usará.
    catalogDatabase.writeCatalogSnapshot(source, fingerprint, rows)
      .catch((error) => console.warn(`[catalog-snapshot] No se pudo guardar ${source}:`, error.message));
  }
  return rows;
}

function loadSourceRows(source, fingerprints) {
  let entry = rowsBySource.get(source);
  if (!entry) {
    // Tienda sin filas: huella vacía, así una primera carga externa también se detecta.
    const fingerprint = fingerprints ? (fingerprints.get(source) || "") : null;
    entry = { fingerprint, loadedAt: new Date().toISOString() };
    entry.rows = fetchSourceRows(source, fingerprint, entry);
    rowsBySource.set(source, entry);
    // Un error no queda cacheado: la próxima reconstrucción reintenta.
    entry.rows.catch(() => {
      if (rowsBySource.get(source) === entry) rowsBySource.delete(source);
    });
  }
  return entry.rows;
}

// Detecta escrituras de otro proceso (scripts/sync-store.js contra la misma
// base) comparando la huella de cada tienda con la que tenía al cargarse.
// Corre en segundo plano, sólo cuando llegan requests, y como mucho una vez
// cada catalogRevalidateMs: ~1 KB en vez de volver a bajar ~13 MB.
function maybeRevalidate() {
  if (!env.catalogRevalidateMs || revalidationPromise || !cachedProducts) return;
  if (Date.now() - lastRevalidation < env.catalogRevalidateMs) return;
  lastRevalidation = Date.now();
  revalidationPromise = catalogDatabase.listCatalogFingerprints()
    .then((current) => {
      for (const [source, entry] of [...rowsBySource]) {
        if (entry.fingerprint !== null && entry.fingerprint !== (current.get(source) || "")) {
          console.info(`[catalog-cache] ${source} cambió fuera de este proceso; se recargará.`);
          invalidateCatalogCache(source);
        }
      }
    })
    .catch((error) => console.warn("[catalog-cache] No se pudo revalidar el catálogo:", error.message))
    .finally(() => { revalidationPromise = null; });
}

const FEMALE_PATTERN = /\bmujer|\bfemenin|\bfeminine\b|\bfemale\b|\bwom[ae]n\b|\bgirls?\b|\blad(?:y|ies)\b|\bher\b|\bfemme\b|\bpour elle\b|\bdama\b|\bdonna\b|\bfille\b/;
const MALE_PATTERN = /\bhombre|\bmasculin|\bmasculine\b|\bmale\b|\bm[ae]n\b|\bboys?\b|\bhim\b|\bhomme\b|\bpour lui\b|\bcaballero|\buomo\b|\bgarcon\b/;
const UNISEX_PATTERN = /\bunisex\b/;
// Elite marca el género al final del nombre: (M) mujer, (H) hombre, (U) unisex.
// Sólo se interpreta en Elite: otra tienda podría usar (M) para masculino.
const ELITE_MARKERS = { h: "Masculino", m: "Femenino", u: "Unisex" };

function explicitGender(name, source) {
  const value = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (source === "elite-cl") {
    const marker = value.match(/\((h|m|u)\)/)?.[1];
    if (marker) return ELITE_MARKERS[marker];
  }
  if (UNISEX_PATTERN.test(value)) return "Unisex";
  if (FEMALE_PATTERN.test(value)) return "Femenino";
  if (MALE_PATTERN.test(value)) return "Masculino";
  return null;
}

// Si ninguna tienda indica el género se deja vacío en vez de asumir Unisex:
// eso inflaba ese filtro con miles de perfumes sin dato.
const UNKNOWN_GENDER = "";

function inferGender(name, source) {
  return explicitGender(name, source) || UNKNOWN_GENDER;
}

// Cada tienda nombra distinto el mismo perfume. Gana el género que más tiendas
// indican; en empate un género concreto gana a Unisex, y si empatan Masculino
// y Femenino se considera Unisex. El resultado no depende del orden de scraping.
function inferGroupGender(products) {
  const votes = { Masculino: 0, Femenino: 0, Unisex: 0 };
  for (const product of products) {
    const gender = explicitGender(product.name, product.source);
    if (gender) votes[gender] += 1;
  }
  const best = Math.max(votes.Masculino, votes.Femenino, votes.Unisex);
  if (!best) return UNKNOWN_GENDER;
  if (votes.Masculino === best && votes.Femenino === best) return "Unisex";
  if (votes.Masculino === best) return "Masculino";
  if (votes.Femenino === best) return "Femenino";
  return "Unisex";
}

function resolvedBrand(product) {
  return cleanBrand(product?.brand) || inferBrandFromName(product?.name);
}

const NOTE_PATTERNS = [
  { id: "n1", regex: /bergamot|bergamota|dior|sauvage|citrus|cítrico|fresco/i },
  { id: "n2", regex: /limon|limón|lemon|bleu|light blue/i },
  { id: "n3", regex: /naranja|orange|terre|1 million|mandarina|mandarin/i },
  { id: "n4", regex: /rosa|rose|floral|flower|miss dior|flowerbomb/i },
  { id: "n5", regex: /jazmin|jazmín|jasmine|black opium|good girl|libre|scandal/i },
  { id: "n6", regex: /lavanda|lavender|acqua|le male|libre|212/i },
  { id: "n7", regex: /iris|polvo|powder|n°5|la vie est belle|homme/i },
  { id: "n8", regex: /cedro|cedar|wood|amaderad|sauvage|bleu|terre|boss/i },
  { id: "n9", regex: /sandalo|sándalo|sandalwood|n°5|santal|boss/i },
  { id: "n10", regex: /vetiver|terre|bleu|aventus|ahumado/i },
  { id: "n11", regex: /vainilla|vanilla|gourmand|sweet|black opium|good girl|flowerbomb|eros|libre/i },
  { id: "n12", regex: /cafe|café|coffee|black opium/i },
  { id: "n13", regex: /cacao|chocolate|good girl|scandal/i },
  { id: "n14", regex: /ambar|ámbar|amber|oriental|sauvage|1 million|eros/i },
  { id: "n15", regex: /incienso|incense|bleu|terre/i },
  { id: "n16", regex: /pimienta|pepper|spicy|especiad|sauvage|1 million/i },
  { id: "n17", regex: /canela|cinnamon|spicy|1 million|boss/i },
  { id: "n18", regex: /acua|acuatico|acuático|marino|aquatic|marine|agua|ocean|invictus/i },
  { id: "n19", regex: /menta|mint|eros|le male/i },
  { id: "n20", regex: /manzana|apple|light blue|boss/i },
  { id: "n21", regex: /pera|pear|la vie est belle/i },
  { id: "n22", regex: /piña|pina|pineapple|tropical|aventus|212/i },
];

async function loadOlfactoryNotesFromDb() {
  if (cachedOlfactoryNotes) return cachedOlfactoryNotes;
  try {
    const res = await query("SELECT * FROM olfactory_notes");
    if (res.rows && res.rows.length) {
      cachedOlfactoryNotes = res.rows;
      return cachedOlfactoryNotes;
    }
  } catch (err) {
    // Fallback
  }
  cachedOlfactoryNotes = DEFAULT_DATA.olfactoryNotes || [];
  return cachedOlfactoryNotes;
}

async function loadBaseProductsFromDb() {
  if (cachedBaseProducts) return cachedBaseProducts;
  try {
    const res = await query("SELECT * FROM base_products");
    if (res.rows && res.rows.length) {
      cachedBaseProducts = res.rows.map((row) => ({
        id: row.id,
        name: row.name,
        brand: row.brand,
        unit: row.unit,
        basePrice: row.base_price,
        category: row.category,
        gender: row.gender,
        description: row.description,
        notes: typeof row.notes === "string" ? JSON.parse(row.notes) : (row.notes || []),
      }));
      return cachedBaseProducts;
    }
  } catch (err) {
    // Fallback
  }
  cachedBaseProducts = DEFAULT_DATA.products || [];
  return cachedBaseProducts;
}

async function loadChainsFromDb() {
  if (cachedChains) return cachedChains;
  try {
    const res = await query("SELECT * FROM chains");
    if (res.rows && res.rows.length) {
      cachedChains = res.rows;
      return cachedChains;
    }
  } catch (err) {
    // Fallback
  }
  cachedChains = DEFAULT_DATA.chains || [];
  return cachedChains;
}

// La huella es "cantidad|epoch en microsegundos del último last_seen_at".
function lastSyncFromFingerprint(fingerprint) {
  const micros = Number(String(fingerprint || "").split("|")[1]);
  return Number.isFinite(micros) && micros > 0 ? new Date(micros / 1000).toISOString() : null;
}

// Estado del caché para el panel de salud. Sólo lee memoria: no consulta la
// base ni dispara una reconstrucción.
function getCatalogStatus() {
  return {
    cached: Boolean(cachedProducts),
    building: Boolean(productsPromise),
    products: cachedProducts ? cachedProducts.length : null,
    lastBuildAt: lastBuild?.at || null,
    lastBuildMs: lastBuild?.durationMs ?? null,
    lastRevalidationAt: lastRevalidation ? new Date(lastRevalidation).toISOString() : null,
    revalidateEveryMs: env.catalogRevalidateMs,
    stores: CATALOG_SOURCES.map((source) => {
      const entry = rowsBySource.get(source);
      return {
        source,
        loaded: Boolean(entry && entry.origin),
        origin: entry?.origin || null,
        rows: entry?.count ?? null,
        loadedAt: entry?.loadedAt || null,
        lastSyncAt: entry ? lastSyncFromFingerprint(entry.fingerprint) : null,
      };
    }),
  };
}

// Cambia cada vez que el catálogo en memoria deja de ser válido: otros cachés
// derivados del catálogo (bajas de precio) lo usan para saber si expiraron.
function getCatalogGeneration() {
  return catalogGeneration;
}

function getDbData() {
  return {
    products: cachedBaseProducts || DEFAULT_DATA.products || [],
    olfactoryNotes: cachedOlfactoryNotes || DEFAULT_DATA.olfactoryNotes || [],
  };
}

function resolveOlfactoryNotes(noteIds, allNotes = getDbData().olfactoryNotes) {
  return (noteIds || []).map((id) => allNotes.find((n) => n.id === id)).filter(Boolean);
}

// A diferencia de NOTE_PATTERNS (que mezcla la nota con pistas de marca o
// línea para adivinar un perfil cuando no hay nada más), esta lista sólo
// busca el nombre real de la nota. Se usa exclusivamente sobre la
// descripción que la propia tienda escribió del producto: si el texto la
// nombra, es un dato real, no una suposición.
const DESCRIPTION_NOTE_PATTERNS = [
  { id: "n1", regex: /bergamota/i },
  { id: "n2", regex: /lim[oó]n(?!cillo)/i },
  { id: "n3", regex: /naranja|mandarina/i },
  { id: "n4", regex: /\brosas?\b|flor(?:es)? blanc/i },
  { id: "n5", regex: /jazm[ií]n/i },
  { id: "n6", regex: /lavanda/i },
  { id: "n7", regex: /\biris\b/i },
  { id: "n8", regex: /cedro/i },
  { id: "n9", regex: /s[aá]ndalo/i },
  { id: "n10", regex: /vetiver/i },
  { id: "n11", regex: /vainilla/i },
  { id: "n12", regex: /\bcaf[eé]\b/i },
  { id: "n13", regex: /cacao|chocolate/i },
  { id: "n14", regex: /[aá]mbar/i },
  { id: "n15", regex: /incienso/i },
  { id: "n16", regex: /pimienta/i },
  { id: "n17", regex: /canela/i },
  { id: "n18", regex: /acu[aá]tic[oa]|marin[oa]/i },
  { id: "n19", regex: /\bmenta\b/i },
  { id: "n20", regex: /manzana/i },
  { id: "n21", regex: /\bperas?\b/i },
  { id: "n22", regex: /pi[ñn]a(?!ta)/i },
];

// Al menos 2 notas nombradas explícitamente para considerarlo una pirámide
// real y no una mención suelta ("con un toque cítrico") sin mayor detalle.
const MIN_DESCRIPTION_NOTES = 2;

function notesFromDescription(description) {
  if (typeof description !== "string" || !description.trim()) return null;
  const text = description.toLowerCase();
  const matched = DESCRIPTION_NOTE_PATTERNS.filter((item) => item.regex.test(text)).map((item) => item.id);
  return matched.length >= MIN_DESCRIPTION_NOTES ? matched.slice(0, 6) : null;
}

function inferOlfactoryNotes(product, gender) {
  const text = `${product.name || ""} ${product.brand || ""} ${product.category || ""}`.toLowerCase();
  const matched = NOTE_PATTERNS.filter((item) => item.regex.test(text)).map((item) => item.id);

  if (matched.length >= 3) return matched.slice(0, 5);

  const defaultsByGender = {
    Masculino: ["n1", "n8", "n16", "n14"],
    Femenino: ["n4", "n5", "n11", "n21"],
    Unisex: ["n1", "n6", "n9", "n18"],
  };
  const defaults = defaultsByGender[gender] || defaultsByGender.Unisex;
  const merged = Array.from(new Set([...matched, ...defaults]));
  return merged.slice(0, 4);
}

// Sólo descripciones reales (perfil curado o texto de la tienda). Antes se
// generaba una plantilla por género que se repetía en miles de fichas.
function realDescription(product) {
  const text = typeof product?.description === "string" ? product.description.trim() : "";
  return text.length > 10 ? text : null;
}

function scentProfileFor(product, profiles) {
  return profiles.find((profile) =>
    normalizeBrand(profile.brand) === normalizeBrand(product.brand) &&
    tokenScore(profile, product) >= 0.6
  ) || null;
}

function toCatalogProduct(product, profiles = getDbData().products, allNotes = getDbData().olfactoryNotes) {
  const inferredBrand = resolvedBrand(product);
  const enrichedProduct = inferredBrand === product.brand ? product : { ...product, brand: inferredBrand };
  const profile = scentProfileFor(enrichedProduct, profiles);
  const gender = inferGender(enrichedProduct.name, enrichedProduct.source);
  const profileNotes = profile?.notes && profile.notes.length ? profile.notes : null;
  const description = realDescription(profile) || realDescription(enrichedProduct);
  // Si la tienda nombra las notas en su propia descripción, es un dato real
  // (igual que el perfil curado). Sólo si no hay ninguna de las dos se cae a
  // la adivinanza por nombre, que sirve para recomendar pero no se muestra
  // como dato de la fragancia (notesInferred).
  const descriptionNotes = profileNotes ? null : notesFromDescription(description);
  const curatedNotes = profileNotes || descriptionNotes;
  const rawNotes = curatedNotes || inferOlfactoryNotes(enrichedProduct, gender);
  const olfactoryNotes = resolveOlfactoryNotes(rawNotes, allNotes);

  return {
    id: `${enrichedProduct.source.replace(/-cl$/, "")}-${enrichedProduct.sku.toLowerCase()}`,
    name: enrichedProduct.name,
    brand: enrichedProduct.brand || "Sin marca",
    unit: enrichedProduct.presentation || "",
    basePrice: enrichedProduct.price || 0,
    category: "Perfumes",
    gender,
    notes: rawNotes,
    notesInferred: !curatedNotes,
    olfactoryNotes,
    description,
    source: enrichedProduct.source,
    sourceUrl: enrichedProduct.url,
    imageUrl: enrichedProduct.imageUrl || null,
    imageUrls: enrichedProduct.imageUrl ? [enrichedProduct.imageUrl] : [],
    available: enrichedProduct.available,
    priceIsMock: Boolean(enrichedProduct.raw?.mockPrice),
    isSet: isSet(enrichedProduct),
    offers: [{
      source: enrichedProduct.source,
      sku: enrichedProduct.sku,
      price: enrichedProduct.price || 0,
      available: enrichedProduct.available,
      productUrl: enrichedProduct.url,
      priceIsMock: Boolean(enrichedProduct.raw?.mockPrice),
    }],
  };
}

// El agrupamiento por marca es O(n^2) dentro de cada marca (cada producto se
// compara contra todos los grupos ya formados). Con miles de productos
// scrapeados esto puede tardar varios segundos de CPU; sin puntos de cesión
// bloquea el event loop completo (incluido el healthcheck) y Render mata el
// proceso por "unhealthy". Cedemos el control cada YIELD_EVERY comparaciones.
const YIELD_EVERY = 200;
const yieldToEventLoop = () => new Promise((resolve) => setImmediate(resolve));

function biggestBucketOf(groupsByKey) {
  let biggest = 0;
  for (const bucket of groupsByKey.values()) {
    if (bucket.length > biggest) biggest = bucket.length;
  }
  return biggest;
}

// Una tienda puede publicar un precio con un error evidente (un frasco de
// 200 ml a $3.900 cuando el resto lo vende sobre $39.990). Se descarta la
// oferta que cuesta menos del 35 % de la mediana de las otras tiendas; hacen
// falta al menos dos tiendas de referencia para que la mediana signifique algo.
const OUTLIER_RATIO = 0.35;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function withoutPriceOutliers(offers) {
  const priced = offers.filter((offer) => offer.price > 0);
  if (priced.length < 3) return offers;
  return offers.filter((offer) => {
    if (!(offer.price > 0)) return true;
    const others = priced.filter((other) => other !== offer).map((other) => other.price);
    return offer.price >= median(others) * OUTLIER_RATIO;
  });
}

// Agrupa los productos de todas las tiendas en perfumes: cada grupo es una
// lista de { product, signature } con a lo más un producto por tienda. Lo usan
// el catálogo y el filtro que deja fuera los perfumes de una sola tienda.
async function groupScrapedProducts(products) {
  const resolvedProducts = products.map((product) => {
    const inferredBrand = resolvedBrand(product);
    const name = decodeEntities(product.name);
    return inferredBrand === product.brand && name === product.name ? product : { ...product, brand: inferredBrand, name };
  });
  // Las tiendas escriben la misma marca de formas distintas (HUGO BOSS, Hugo
  // Boss, HUGOBOSS). Se unifica antes de agrupar para que el matching y el
  // filtro de marca vean una sola.
  const brandNames = canonicalBrandNames(resolvedProducts.map((product) => product.brand));
  const enrichedProducts = resolvedProducts.map((product) => {
    const brand = brandNames.get(product.brand);
    return brand && brand !== product.brand ? { ...product, brand } : product;
  });
  const byBrand = new Map();
  for (const product of enrichedProducts) {
    const brandKey = normalizeBrand(product.brand) || "unknown";
    let list = byBrand.get(brandKey);
    if (!list) {
      list = [];
      byBrand.set(brandKey, list);
    }
    list.push(product);
  }
  const groups = [];
  // Contamos comparaciones reales (candidatos revisados), no productos: un solo
  // producto puede necesitar revisar varios grupos ya formados, y ceder solo
  // entre productos deja esa revisión completa sin cortes.
  let comparisons = 0;
  let largestBucket = 0;
  for (const brandProducts of byBrand.values()) {
    const brandGroups = [];
    // Índice de grupos por clave de bloqueo. Dos productos con claves distintas
    // no pueden ser el mismo perfume, así que revisar sólo su propia cubeta da
    // el mismo resultado que recorrer todos los grupos de la marca, pero sin el
    // coste cuadrático: marcas como Lattafa superan los 800 productos.
    const groupsByKey = new Map();
    for (const product of brandProducts) {
      const signature = productSignature(product);
      const candidates = groupsByKey.get(signature.blockingKey);
      // Un producto sólo puede unirse si es compatible con todo el grupo y no
      // duplica la misma tienda. Evita el "encadenamiento" A≈B y B≈C cuando
      // A y C son variantes distintas, un problema más visible al sumar fuentes.
      let matchedGroup = null;
      for (const candidate of candidates || []) {
        comparisons += 1;
        if (comparisons % YIELD_EVERY === 0) await yieldToEventLoop();
        if (candidate.some((item) => item.signature.source === signature.source)) continue;
        if (candidate.every((item) => samePerfumeSignatures(item.signature, signature))) {
          matchedGroup = candidate;
          break;
        }
      }
      const member = { product, signature };
      if (matchedGroup) {
        matchedGroup.push(member);
      } else {
        // El grupo entra a la vez en el orden de salida y en su cubeta, para
        // conservar el mismo orden de catálogo que la versión sin índice.
        const created = [member];
        brandGroups.push(created);
        if (candidates) candidates.push(created);
        else groupsByKey.set(signature.blockingKey, [created]);
      }
    }
    groups.push(...brandGroups);
    largestBucket = Math.max(largestBucket, biggestBucketOf(groupsByKey));
  }

  // El coste real ya no depende del tamaño de la marca sino de la cubeta más
  // grande, que es lo único que se recorre por producto.
  if (largestBucket > 500) {
    console.warn(`mergeScrapedProducts: la cubeta mas grande tiene ${largestBucket} grupos; revisa la clave de bloqueo si sigue creciendo.`);
  }
  return groups;
}

async function mergeScrapedProducts(products) {
  const dbData = getDbData();
  const profiles = dbData.products;
  const allNotes = dbData.olfactoryNotes;
  const groups = await groupScrapedProducts(products);

  return groups.map((group) => {
    const converted = group.map(({ product }) => toCatalogProduct(product, profiles, allNotes));
    const representative = converted.find((product) => product.source === "falabella-cl") || converted[0];
    // La tienda representante puede no entregar imagen, aunque otra oferta del
    // mismo perfume sí. El card debe aprovechar cualquier imagen válida del
    // grupo, sin alterar la oferta o el precio que se usa como representante.
    const imageUrls = [...new Set(
      converted
        .map((product) => typeof product.imageUrl === "string" ? product.imageUrl.trim() : "")
        .filter(Boolean)
    )];
    const imageUrl = imageUrls[0] || null;
    const offersBySource = new Map();
    for (const offer of converted.flatMap((product) => product.offers)) {
      const current = offersBySource.get(offer.source);
      const shouldReplace = !current
        || (offer.available && !current.available)
        || (offer.available === current.available && offer.price > 0 && (!current.price || offer.price < current.price));
      if (shouldReplace) offersBySource.set(offer.source, offer);
    }
    const offers = withoutPriceOutliers([...offersBySource.values()]);
    const positivePrices = offers.filter((offer) => offer.price > 0).map((offer) => offer.price);
    const gender = inferGroupGender(converted);
    const curated = converted.find((product) => !product.notesInferred && product.notes?.length);
    const notes = curated?.notes || inferOlfactoryNotes(representative, gender);
    const olfactoryNotes = resolveOlfactoryNotes(notes, allNotes);
    const description = converted.map((product) => product.description).find(Boolean) || null;

    return {
      ...representative,
      imageUrl,
      imageUrls,
      gender,
      notes,
      notesInferred: !curated,
      olfactoryNotes,
      description,
      source: offers.length > 1 ? "multi-store" : representative.source,
      sourceUrl: offers.length > 1 ? null : representative.sourceUrl,
      basePrice: positivePrices.length ? Math.min(...positivePrices) : 0,
      // Sólo declarar agotado cuando todas las tiendas confirman falta de stock.
      available: [...offersBySource.values()].some((offer) => offer.available !== false),
      priceIsMock: offers.every((offer) => offer.priceIsMock),
      offers,
      matchedStores: offers.length,
      aliases: converted.map((product) => product.id),
    };
  });
}

async function getProducts() {
  if (cachedProducts) {
    maybeRevalidate();
    return cachedProducts;
  }
  if (!productsPromise) {
    const generation = catalogGeneration;
    const startedAt = Date.now();
    const pending = buildProducts().then((products) => {
      // Si hubo una invalidación mientras se construía, el resultado se entrega
      // a quienes lo esperaban pero no se guarda: no pisa datos más nuevos.
      if (generation === catalogGeneration) {
        cachedProducts = products;
        lastRevalidation = Date.now();
        lastBuild = { at: new Date().toISOString(), durationMs: Date.now() - startedAt };
      }
      return products;
    });
    productsPromise = pending;
    pending.then(
      () => { if (productsPromise === pending) productsPromise = null; },
      () => { if (productsPromise === pending) productsPromise = null; }
    );
  }
  return productsPromise;
}

// Filas guardadas de cada tienda (Map tienda -> filas), con la misma caché y
// snapshots que el catálogo: en el backend no vuelve a descargar nada.
async function loadCatalogRows(sources = CATALOG_SOURCES) {
  const missing = sources.some((source) => !rowsBySource.has(source));
  const fingerprints = missing ? await currentFingerprints() : null;
  const lists = await Promise.all(sources.map((source) => loadSourceRows(source, fingerprints)));
  return new Map(sources.map((source, index) => [source, lists[index]]));
}

async function buildProducts() {
  await loadOlfactoryNotesFromDb();
  await loadBaseProductsFromDb();

  // Sólo se pide la huella si hay alguna tienda que cargar (arranque en frío o
  // tienda invalidada); se toma antes de las filas para no perder cambios y
  // decide si sirve el snapshot comprimido.
  const missing = CATALOG_SOURCES.some((source) => !rowsBySource.has(source));
  const fingerprints = missing ? await currentFingerprints() : null;
  const scrapedLists = await Promise.all(CATALOG_SOURCES.map((source) => loadSourceRows(source, fingerprints)));
  const rawScraped = scrapedLists.flat();

  const scraped = await mergeScrapedProducts(rawScraped);
  const dbData = getDbData();
  const allNotes = dbData.olfactoryNotes;

  const dbProducts = dbData.products.map((p) => {
    const gender = p.gender || inferGender(p.name);
    const curatedNotes = p.notes && p.notes.length ? p.notes : null;
    const notes = curatedNotes || inferOlfactoryNotes(p, gender);
    const olfactoryNotes = resolveOlfactoryNotes(notes, allNotes);
    return {
      ...p,
      gender,
      notes,
      notesInferred: !curatedNotes,
      olfactoryNotes,
      description: realDescription(p),
      // Los productos base no pasan por toCatalogProduct(), por lo que deben
      // incluir esta propiedad para que el filtro de presentación sea fiable.
      isSet: isSet({ name: p.name, presentation: p.unit }),
    };
  });

  return [...scraped, ...dbProducts];
}

async function getProductById(id) {
  const products = await getProducts();
  return products.find((product) => product.id === id || product.aliases?.includes(id)) || null;
}

async function getChains() {
  return await loadChainsFromDb();
}

async function getOlfactoryNotes() {
  return await loadOlfactoryNotesFromDb();
}

async function getNoteById(id) {
  const notes = await getOlfactoryNotes();
  return notes.find((note) => note.id === id) || null;
}

module.exports = {
  getProducts,
  getProductById,
  getChains,
  getOlfactoryNotes,
  getNoteById,
  mergeScrapedProducts,
  groupScrapedProducts,
  loadCatalogRows,
  invalidateCatalogCache,
  notesFromDescription,
  CATALOG_SOURCES,
  getCatalogGeneration,
  getCatalogStatus,
};
