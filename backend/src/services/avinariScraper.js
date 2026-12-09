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
// Cosmetic). Este servicio es estrictamente de lectura: usa search_catalog y
// nunca crea carrito ni checkout.
const PAGE_SIZE = 24;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let lastRequestAt = 0;
let cursorCache = { expiresAt: 0, cursors: new Map([[1, null]]) };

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
  await sleep(Math.max(0, lastRequestAt + delay - Date.now()));
}

function parseMcpResult(response) {
  if (response?.error) throw new Error(`Avinari UCP: ${response.error.message || "error desconocido"}.`);
  const result = response?.result;
  if (!result) throw new Error("Avinari UCP no devolvió un resultado de catálogo.");
  if (result.isError) {
    const message = result.content?.find((item) => item.type === "text")?.text;
    throw new Error(`Avinari UCP: ${message || "la operación de catálogo falló"}.`);
  }
  if (result.structuredContent) return result.structuredContent;
  const text = result.content?.find((item) => item.type === "text")?.text;
  if (text) return JSON.parse(text);
  throw new Error("Avinari UCP no devolvió contenido estructurado.");
}

async function callCatalogTool(name, catalog, retryCount = 0) {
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

  if (response.status === 429 && retryCount < 1) {
    const retryAfter = Number(response.headers.get("retry-after") || 0);
    await sleep(Math.max(1000, Math.min(retryAfter || 2, 60) * 1000));
    return callCatalogTool(name, catalog, retryCount + 1);
  }
  if (response.status === 429) throw new Error("Avinari limitó temporalmente las solicitudes UCP (HTTP 429).");
  if (!response.ok) throw new Error(`Avinari UCP respondió HTTP ${response.status}.`);
  return parseMcpResult(await response.json());
}

// La búsqueda por texto libre ("perfume") es relevancia, no catálogo completo:
// Shopify la corta a un puñado de resultados (24, sin siguiente página) porque
// los títulos de Avinari no contienen literalmente la palabra "perfume" (dicen
// "Edp", la marca, etc.). Todos los productos comparten esta categoría de la
// taxonomía estándar de Shopify ("Fragancias"); filtrar por ella en vez de por
// texto sí pagina el catálogo completo (verificado: 71 productos reales contra
// los 24 que devolvía la búsqueda por palabra).
const FRAGRANCE_CATEGORY = "gid://shopify/TaxonomyCategory/hb-3-2-8-3";

async function searchCatalog({ query = "", cursor = null, limit = PAGE_SIZE } = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || PAGE_SIZE, 1), PAGE_SIZE);
  const catalog = {
    query,
    context: { address_country: "CL", currency: "CLP" },
    filters: { categories: [FRAGRANCE_CATEGORY] },
    pagination: { limit: safeLimit, ...(cursor ? { cursor } : {}) },
  };
  const result = await callCatalogTool("search_catalog", catalog);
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
      tags: Array.isArray(product.tags) ? product.tags : [],
      collections: (product.collections || []).map((collection) => collection.handle || collection.title).filter(Boolean),
      brandSource: brand.source,
      catalogProtocol: "UCP/MCP 2026-04-08",
    },
  };
}

function resetCursorCache() {
  cursorCache = { expiresAt: Date.now() + 15 * 60 * 1000, cursors: new Map([[1, null]]) };
}

async function scrapeDirectCatalogPage(page = 1) {
  if (!Number.isInteger(page) || page < 1) throw new Error("La página de Avinari debe ser un entero positivo.");
  if (cursorCache.expiresAt <= Date.now()) resetCursorCache();
  if (!cursorCache.cursors.has(page)) {
    throw new Error("No se puede saltar páginas UCP: la sincronización debe recorrer sus cursores en orden.");
  }
  const data = await searchCatalog({ cursor: cursorCache.cursors.get(page), limit: PAGE_SIZE });
  const pagination = data.pagination || { has_next_page: false };
  if (pagination.has_next_page && pagination.cursor) cursorCache.cursors.set(page + 1, pagination.cursor);
  const products = data.products.map(normalizeProduct);
  return {
    products,
    page,
    totalPages: pagination.has_next_page ? page + 1 : page,
    scanned: data.products.length,
    ...(Number.isInteger(pagination.total_count) ? { directTotal: pagination.total_count } : {}),
  };
}

async function scrapeProduct(productUrl) {
  const url = new URL(assertAvinariUrl(productUrl));
  const handle = url.pathname.match(/^\/products\/([^/]+)\/?$/i)?.[1];
  if (!handle) throw new Error("La URL debe apuntar a una ficha pública /products/{handle}.");
  const data = await searchCatalog({ query: decodeURIComponent(handle), limit: PAGE_SIZE });
  const product = data.products.find((item) => item.handle === handle || item.url === url.toString());
  if (!product) throw new Error("Avinari UCP no encontró el producto solicitado.");
  return normalizeProduct(product);
}

async function scrapeProductOrFallback(productUrl) {
  return { product: await scrapeProduct(productUrl), warning: null };
}

async function scrapePerfumeCatalog(maxProducts = 12) {
  const limit = Math.min(Math.max(Number(maxProducts) || 12, 1), PAGE_SIZE);
  const data = await searchCatalog({ limit });
  return data.products.map((product) => {
    try {
      const normalized = normalizeProduct(product);
      return { url: normalized.url, ok: true, product: normalized };
    } catch (error) {
      return { url: product?.url || null, ok: false, error: error.message };
    }
  });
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
  scrapeDirectCatalogPage,
  scrapeProduct,
  scrapeProductOrFallback,
  scrapePerfumeCatalog,
};
