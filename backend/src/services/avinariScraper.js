const {
  avinariUserAgent,
  avinariMinDelayMs,
  avinariMaxDelayMs,
  avinariRequestTimeoutMs,
  avinariUcpEndpoint,
  avinariUcpAgentProfile,
} = require("../config/env");
const { inferBrandFromName } = require("../models/productMatcher");

// Avinari solicita explícitamente UCP/MCP para el catálogo (mismo protocolo que
// Cosmetic). Este servicio es estrictamente de lectura: usa sitemap y search_catalog y
// nunca crea carrito ni checkout.
const PAGE_SIZE = 250;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastRequestAt = 0;
let retryAfterUntil = 0;
let catalogSnapshot = null;

function assertAvinariUrl(value) {
  const url = new URL(value);
  if (url.protocol !== "https:" || !/(^|\.)avinari\.cl$/i.test(url.hostname)) {
    throw new Error("La URL debe pertenecer a https://avinari.cl.");
  }
  const blocked = [
    /^\/admin(?:\/|$)/i,
    /^\/(?:cart|carts|orders|checkouts?|account)(?:\/|$)/i,
    /^\/services(?:\/|$)/i,
    /^\/sf_/i,
    /^\/recommendations\/products(?:\/|$)/i,
  ];
  if (blocked.some((pattern) => pattern.test(url.pathname))) {
    throw new Error("La URL está excluida por robots.txt de Avinari.");
  }
  return url.toString();
}

function buildAvinariUcpEndpoint() {
  const url = new URL(avinariUcpEndpoint);
  const permittedHosts = new Set(["avinari.cl", "www.avinari.cl", "avinari.myshopify.com"]);
  if (url.protocol !== "https:" || !permittedHosts.has(url.hostname) || url.pathname !== "/api/ucp/mcp") {
    throw new Error("El endpoint UCP de Avinari debe ser HTTPS y usar /api/ucp/mcp.");
  }
  return url.toString();
}

function ucpMeta() {
  return {
    "ucp-agent": {
      // Perfil público compatible de Shopify para la negociación de capacidades UCP.
      profile: avinariUcpAgentProfile,
    },
  };
}

async function waitForRateLimit() {
  const min = Math.max(0, avinariMinDelayMs);
  const max = Math.max(min, avinariMaxDelayMs);
  const delay = min + Math.floor(Math.random() * (max - min + 1));
  await sleep(Math.max(0, lastRequestAt + delay - Date.now(), retryAfterUntil - Date.now()));
}

function parseMcpResult(response) {
  if (response?.error) throw new Error(`Avinari UCP: ${response.error.message || "error desconocido"}.`);
  const result = response?.result;
  if (!result) throw new Error("Avinari UCP no devolvió un resultado de catálogo.");
  if (result.isError) {
    const message = result.content?.find((item) => item.type === "text")?.text;
    throw new Error(`Avinari UCP: ${message || "la operación de catálogo falló"}.`);
  }
  let data = result.structuredContent;
  const text = result.content?.find((item) => item.type === "text")?.text;
  if (!data && text) data = JSON.parse(text);
  if (!data) throw new Error("Avinari UCP no devolvió contenido estructurado.");
  if (data.ucp?.status === "error") {
    throw new Error(`Avinari UCP: ${data.messages?.find((item) => item.type === "error")?.content || "la operación de catálogo falló"}.`);
  }
  return data;
}

async function handleRateLimit(response, retryCount, onRateLimit) {
  if (response.status !== 429) return false;
  const header = response.headers.get("retry-after");
  const seconds = Number(header);
  const retryAfterMs = header && Number.isFinite(seconds)
    ? seconds * 1000 : Date.parse(header || "") - Date.now();
  const delay = Math.max(1000, Number.isFinite(retryAfterMs) ? retryAfterMs : 30000 * (retryCount + 1));
  retryAfterUntil = Date.now() + delay;
  if (onRateLimit) await onRateLimit(retryAfterUntil);
  if (retryCount >= 3) throw new Error("Avinari limitó temporalmente las solicitudes (HTTP 429).");
  console.warn(`[avinari] HTTP 429: reintento ${retryCount + 1}/3 en ${Math.ceil(delay / 1000)} s.`);
  await sleep(delay);
  return true;
}

async function callCatalogTool(name, catalog, retryCount = 0, onRateLimit) {
  await waitForRateLimit();
  lastRequestAt = Date.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), avinariRequestTimeoutMs);
  let response;
  try {
    response = await fetch(buildAvinariUcpEndpoint(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "User-Agent": avinariUserAgent,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: `fullfragrance-${Date.now()}`,
        method: "tools/call",
        params: { name, arguments: { meta: ucpMeta(), catalog } },
      }),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }

  if (await handleRateLimit(response, retryCount, onRateLimit)) {
    return callCatalogTool(name, catalog, retryCount + 1, onRateLimit);
  }
  if (!response.ok) throw new Error(`Avinari UCP respondió HTTP ${response.status}.`);
  return parseMcpResult(await response.json());
}

// La taxonomía oficial evita inferir el tipo de producto por su nombre.
// hb-3-2-8 es Perfumes y colonias (Fragancias), con EDT, EDP y extractos
// como descendientes. hb-3-2-8-3 por sí sola sólo incluye aguas de perfume.
// Fuente: github.com/Shopify/product-taxonomy, dist/es/categories.txt.
const FRAGRANCE_CATEGORY = "gid://shopify/TaxonomyCategory/hb-3-2-8";

async function searchCatalog({ query = "", cursor = null, limit = PAGE_SIZE, categories, onRateLimit } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || PAGE_SIZE, 1), PAGE_SIZE);
  const catalog = {
    query,
    context: { address_country: "CL", currency: "CLP" },
    filters: { available: false, ...(categories ? { categories } : {}) },
    pagination: { limit: safeLimit, ...(cursor ? { cursor } : {}) },
  };
  const result = await callCatalogTool("search_catalog", catalog, 0, onRateLimit);
  if (!Array.isArray(result.products)) throw new Error("Avinari UCP no devolvió productos de catálogo.");
  return result;
}

function parsePrice(value) {
  if (value === undefined || value === null || value === "") return null;
  const raw = typeof value === "object" ? value.amount : value;
  const amount = Number(String(raw).replace(",", "."));
  return Number.isFinite(amount) ? Math.round(amount) : null;
}

function extractPresentation(name, variantTitle = "") {
  const match = `${name || ""} ${variantTitle || ""}`.match(/\b\d+(?:[,.]\d+)?\s*(?:ml|g|kg|oz|unidades?|u)\b/i);
  return match ? match[0] : null;
}

function gidTail(value) {
  const match = String(value || "").match(/\/(\d+)$/);
  return match ? match[1] : String(value || "").trim() || null;
}

function stripHtml(value) {
  return String(value || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanBrand(value) {
  return String(value || "")
    .replace(/^marca\s*:\s*/i, "")
    .replace(/\b(?:perfumes?|parfums?|fragrances?)\b\.?$/i, "")
    .replace(/[.,;:]+$/g, "")
    .replace(/\s+/g, " ")
    .trim() || null;
}

// Las colecciones de Avinari vienen en MAYÚSCULAS ("ARMAF", "FRENCH AVENUE",
// "PAMELA DÍAZ"); si la marca coincide con una conocida usamos su forma
// canónica, y si no, capitalizamos palabra por palabra en vez de dejarla gritando.
const MINOR_WORDS = new Set(["de", "del", "la", "el", "los", "las", "y"]);

function normalizeBrandCasing(value) {
  const text = String(value || "").trim();
  if (!text || /\p{Ll}/u.test(text)) return text;
  const known = inferBrandFromName(text);
  if (known) return known;
  return text
    .toLowerCase()
    .split(" ")
    .map((word, index) => (index > 0 && MINOR_WORDS.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(" ");
}

function brandFromCollections(collections) {
  for (const collection of collections || []) {
    const title = String(collection?.title || "").trim();
    if (!title) continue;
    const perfumePrefix = title.match(/^perfumes?\s+(.+)$/i);
    if (perfumePrefix) {
      const candidate = perfumePrefix[1];
      if (!/^(?:para|entre|hasta|sobre|arabes?|tradicional(?:es)?|destacados?|invierno|otoñ|verano|hombre|mujer|unisex|celebridades?|dise[ñn]ador(?:es)?|comercial(?:es)?|nicho|importados?|premium|exclusivos?|lujo)/i.test(candidate)) {
        return cleanBrand(candidate);
      }
      continue;
    }
    if (/^(?:perfumes?|tienda|todos los productos disponibles|te avisamos cuando lleguen|regalos|novedades|ofertas|sets?)$/i.test(title)) continue;
    return cleanBrand(title);
  }
  return null;
}

function brandFromDescription(description) {
  const text = stripHtml(description);
  // La ficha técnica viene como "Marca: X Nombre: Y Concentración: Z" sin
  // separadores: la marca termina en la siguiente etiqueta "Palabra:", sea
  // cual sea (Nombre, Línea, Concentración, Familia olfativa…).
  const labelled = text.match(/\b[Mm]arca\s*:\s*([^\n.]+?)(?=\s+(?:\p{Lu}\p{L}*(?:\s+\p{Ll}+)?|género|genero|tipo|tamañ\p{L}*|aroma|notas)\s*:|$)/u);
  if (labelled) return cleanBrand(labelled[1]);
  const fromFragrance = text.match(/\bde\s+([A-ZÁÉÍÓÚÑ][\p{L}\d&.'-]*(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}\d&.'-]*){0,3})\s*(?:,|es\s+una|es\s+un|son\s+)/u);
  return fromFragrance ? cleanBrand(fromFragrance[1]) : null;
}

function brandFromTitle(title) {
  // En Avinari el título suele empezar con la marca ("Armaf Dubai Nights...").
  const leading = String(title || "").match(/^([A-ZÁÉÍÓÚÑ][\p{L}\d&.'-]*(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}\d&.'-]*){0,2})\s+/u);
  if (leading) return cleanBrand(leading[1]);
  const trailing = String(title || "").match(/\bde\s+([A-ZÁÉÍÓÚÑ][\p{L}\d&.'-]*(?:\s+[A-ZÁÉÍÓÚÑ][\p{L}\d&.'-]*){0,3})\s*$/u);
  return trailing ? cleanBrand(trailing[1]) : null;
}

function productBrand(product) {
  const declared = cleanBrand(product?.brand?.name || product?.brand || product?.vendor || product?.metadata?.brand);
  if (declared) return { brand: declared, source: "declared" };
  // Primero las marcas conocidas: algunas fichas de Avinari no tienen colección
  // de marca propia y solo quedan en colecciones promocionales ("5% excepto
  // nicho y Hawas Chrome"), que no es una marca aunque pase el filtro de
  // genéricos. Revisar la lista curada primero evita que esas fichas sueltas
  // terminen con el nombre de una promoción como si fuera la marca.
  const knownBrand = inferBrandFromName(`${product?.title || ""} ${stripHtml(product?.description?.html || product?.description?.text || product?.description)}`);
  if (knownBrand) return { brand: knownBrand, source: "known-title" };
  const collectionBrand = brandFromCollections(product?.collections);
  if (collectionBrand) return { brand: normalizeBrandCasing(collectionBrand), source: "collection" };
  const descriptionBrand = brandFromDescription(product?.description?.html || product?.description?.text || product?.description);
  if (descriptionBrand) return { brand: descriptionBrand, source: "description" };
  const titleBrand = brandFromTitle(product?.title);
  return { brand: titleBrand, source: titleBrand ? "title" : null };
}

function normalizeProduct(product) {
  if (!product?.id || !product?.title || !product?.url) {
    throw new Error("El producto UCP de Avinari no contiene id, título o URL.");
  }
  const variants = Array.isArray(product.variants) ? product.variants : [];
  const variant = variants.find((item) => item?.availability?.available) || variants[0] || null;
  const price = parsePrice(variant?.price ?? product.price_range?.min);
  const sku = String(variant?.sku || gidTail(variant?.id) || gidTail(product.id) || "").trim();
  if (!sku) throw new Error("El producto UCP de Avinari no contiene SKU o identificador de variante.");
  const productUrl = assertAvinariUrl(product.url);
  const brand = productBrand(product);
  const imageUrl = product.media?.find((media) => media?.type === "image")?.url
    || variant?.media?.find((media) => media?.type === "image")?.url
    || null;
  const available = Boolean(variant?.availability?.available && price !== null);
  return {
    source: "avinari-cl",
    sku,
    brand: brand.brand,
    name: String(product.title).trim(),
    price,
    currency: String(variant?.price?.currency || product.price_range?.min?.currency || "CLP").trim() || "CLP",
    presentation: extractPresentation(product.title, variant?.title),
    imageUrl,
    available,
    url: productUrl,
    description: stripHtml(product.description?.html || product.description?.text || product.description),
    raw: {
      ucpProductId: String(product.id),
      ucpVariantId: variant?.id ? String(variant.id) : null,
      compareAtPrice: parsePrice(variant?.list_price ?? product.list_price_range?.min),
      referenceScope: variant?.list_price != null ? 'variant' : 'product_fallback',
      tags: Array.isArray(product.tags) ? product.tags : [],
      collections: (product.collections || []).map((collection) => collection.handle || collection.title).filter(Boolean),
      brandSource: brand.source,
      catalogProtocol: "UCP/MCP 2026-04-08",
    },
  };
}

function sitemapLocations(xml) {
  if (!/<(?:sitemapindex|urlset)\b/i.test(xml)) {
    throw new Error("Avinari no devolvió un sitemap XML válido.");
  }
  // Sólo <loc>, nunca <image:loc>; las imágenes no son fichas de producto.
  return [...xml.matchAll(/<loc>\s*([^<]+)\s*<\/loc>/gi)]
    .map((match) => match[1].trim().replace(/&amp;/g, "&"));
}

async function fetchSitemap(url, onRateLimit, retryCount = 0) {
  const safeUrl = new URL(assertAvinariUrl(url));
  if (!/^\/sitemap(?:_products_\d+)?\.xml$/.test(safeUrl.pathname)) {
    throw new Error("La URL no es un sitemap de productos de Avinari.");
  }
  await waitForRateLimit();
  lastRequestAt = Date.now();
  const response = await fetch(safeUrl.toString(), {
    headers: { "User-Agent": avinariUserAgent },
    signal: AbortSignal.timeout(avinariRequestTimeoutMs),
  });
  if (await handleRateLimit(response, retryCount, onRateLimit)) return fetchSitemap(url, onRateLimit, retryCount + 1);
  if (!response.ok) throw new Error(`El sitemap de Avinari respondió HTTP ${response.status}.`);
  return sitemapLocations(await response.text());
}

async function getCatalogProductUrls({ onRateLimit } = {}) {
  const locations = await fetchSitemap("https://avinari.cl/sitemap.xml", onRateLimit);
  const urls = new Set();
  for (const location of locations) {
    const url = new URL(assertAvinariUrl(location));
    if (!/^\/sitemap_products_\d+\.xml$/.test(url.pathname)) continue;
    for (const productUrl of await fetchSitemap(url.toString(), onRateLimit)) {
      const product = new URL(assertAvinariUrl(productUrl));
      if (!/^\/products\/[^/]+\/?$/.test(product.pathname)) continue;
      product.search = "";
      product.hash = "";
      urls.add(product.toString().replace(/\/$/, ""));
    }
  }
  if (!urls.size) throw new Error("El sitemap de Avinari no contiene productos.");
  // Orden estable para los lotes y sus checkpoints; no depende del orden XML.
  return [...urls].sort();
}

function isFragrance(product) {
  return (product?.categories || []).some((category) =>
    category.taxonomy === "shopify" && (category.value === FRAGRANCE_CATEGORY
      || category.value?.startsWith(`${FRAGRANCE_CATEGORY}-`)));
}

async function findProduct(productUrl, onRateLimit) {
  const url = new URL(assertAvinariUrl(productUrl));
  const handle = url.pathname.match(/^\/products\/([^/]+)\/?$/i)?.[1];
  if (!handle) throw new Error("La URL debe apuntar a una ficha pública /products/{handle}.");
  // get_product sólo acepta GID: URL y handle devuelven product_not_found.
  // search_catalog con el campo handle: resuelve el identificador exacto;
  // el handle como texto libre omite fichas reales (por ejemplo Adyan Norah).
  // Se exige además coincidencia exacta para no
  // confundir EDT/EDP ni tamaños similares entre resultados por relevancia.
  const data = await searchCatalog({ query: `handle:${decodeURIComponent(handle)}`, limit: PAGE_SIZE, onRateLimit });
  const product = data.products.find((item) => item.handle === decodeURIComponent(handle)
    || item.url?.replace(/\/$/, "") === `${url.origin}${url.pathname}`.replace(/\/$/, ""));
  if (!product) throw new Error(`Avinari UCP no encontró el producto solicitado: ${url.pathname}.`);
  return product;
}

async function scrapeDirectCatalogPage(page = 1, { urls, results, onProduct, onRateLimit, resumeAfter = 0 } = {}) {
  if (!Number.isInteger(page) || page < 1) throw new Error("La página de Avinari debe ser un entero positivo.");
  retryAfterUntil = Math.max(retryAfterUntil, resumeAfter);
  // Un snapshot se mantiene durante todo el recorrido, aunque dure más de
  // quince minutos. También se puede restaurar desde un checkpoint en disco.
  if (urls) {
    if (catalogSnapshot?.urls !== urls) catalogSnapshot = { urls, results: results || new Map() };
  } else if (!catalogSnapshot || (page === 1 && catalogSnapshot.firstPageComplete)) {
    catalogSnapshot = { urls: await getCatalogProductUrls({ onRateLimit }), results: new Map() };
  }
  const snapshot = catalogSnapshot;
  const totalPages = Math.ceil(snapshot.urls.length / PAGE_SIZE);
  if (page > totalPages) throw new Error("El lote de Avinari está fuera del sitemap.");
  const batch = snapshot.urls.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const products = [];
  const discardedProducts = [];
  const pending = batch.filter((url) => !snapshot.results.has(url));
  if (pending.length) {
    // La búsqueda vacía devuelve sólo los primeros `limit` candidatos y puede
    // anunciar has_next_page:false aunque queden cientos de fragancias. El
    // sitemap aporta cobertura; OR de hasta 250 handles limita los candidatos
    // a este lote, sin una solicitud por ficha ni consultas de detalle.
    const query = pending.map((url) => `handle:${decodeURIComponent(new URL(url).pathname.split("/").pop())}`).join(" OR ");
    const pendingByHandle = new Map(pending.map((url) => [decodeURIComponent(new URL(url).pathname.split("/").pop()), url]));
    const cursors = new Set();
    let cursor = null;
    do {
      const data = await searchCatalog({ query, cursor, limit: PAGE_SIZE, categories: [FRAGRANCE_CATEGORY], onRateLimit });
      const pagination = data.pagination;
      if (typeof pagination?.has_next_page !== "boolean") throw new Error("Avinari UCP no devolvió la paginación del catálogo.");
      for (const product of data.products) {
        const url = pendingByHandle.get(product.handle);
        // Mantener coincidencia exacta y filtro local aunque UCP ignore filtros.
        if (!url || snapshot.results.has(url)) continue;
        const result = isFragrance(product)
          ? { product: normalizeProduct(product) }
          : { discarded: { url, categories: product.categories || [], reason: "Categoría Shopify distinta de Fragancias" } };
        if (onProduct) await onProduct(url, result);
        snapshot.results.set(url, result);
      }
      if (!pagination.has_next_page) break;
      if (!pagination.cursor || cursors.has(pagination.cursor)) throw new Error("Avinari UCP devolvió un cursor ausente o repetido.");
      cursor = pagination.cursor;
      cursors.add(cursor);
    } while (true);
    for (const url of pending) {
      if (snapshot.results.has(url)) continue;
      const result = { discarded: { url, categories: [], reason: "Sin coincidencia UCP en Fragancias" } };
      if (onProduct) await onProduct(url, result);
      snapshot.results.set(url, result);
    }
  }
  for (const url of batch) {
    const result = snapshot.results.get(url);
    if (result.product) products.push(result.product);
    else discardedProducts.push(result.discarded);
  }
  if (page === 1) snapshot.firstPageComplete = true;
  return {
    products,
    page,
    totalPages,
    scanned: batch.length,
    directTotal: snapshot.urls.length,
    discarded: discardedProducts.length,
    discardedProducts,
  };
}

async function scrapeProduct(productUrl) {
  const product = await findProduct(productUrl);
  if (!isFragrance(product)) throw new Error("El producto de Avinari no pertenece a la categoría Shopify Fragancias.");
  return normalizeProduct(product);
}

async function scrapeProductOrFallback(productUrl) {
  return { product: await scrapeProduct(productUrl), warning: null };
}

async function scrapePerfumeCatalog(maxProducts = 12) {
  const limit = Math.min(Math.max(Number(maxProducts) || 12, 1), PAGE_SIZE);
  const results = [];
  const data = await searchCatalog({ categories: [FRAGRANCE_CATEGORY], limit });
  for (const product of data.products) {
    if (!isFragrance(product)) continue;
    try {
      results.push({ url: product.url, ok: true, product: normalizeProduct(product) });
    } catch (error) {
      results.push({ url: product.url, ok: false, error: error.message });
    }
    if (results.length >= limit) break;
  }
  return results;
}

module.exports = {
  assertAvinariUrl,
  buildAvinariUcpEndpoint,
  parsePrice,
  extractPresentation,
  gidTail,
  productBrand,
  normalizeProduct,
  searchCatalog,
  sitemapLocations,
  getCatalogProductUrls,
  isFragrance,
  scrapeDirectCatalogPage,
  scrapeProduct,
  scrapeProductOrFallback,
  scrapePerfumeCatalog,
};
