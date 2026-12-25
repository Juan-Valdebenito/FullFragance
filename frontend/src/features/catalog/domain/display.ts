import type { ApiPrice } from "@/shared/api/types";
import { perfumeSegmentForBrand } from "./segment";

// Textos cortos para tarjetas y sugerencias. Todo se deriva del nombre, el
// formato y los precios que entrega la API: si un dato no está, no se muestra.

const NOISE = [
  /\b(?:perfume|perfumes|fragancia|colonia para|locion)\b/gi,
  /\b(?:eau de parfum|eau de toilette|eau de cologne|edp|edt|edc)\b/gi,
  /\b(?:para|for)\s+(?:hombre|mujer|caballero|dama|him|her|men|women)\b/gi,
  /\b(?:hombre|mujer|caballero|dama|unisex|masculino|femenino)\b/gi,
  /\b\d+(?:[.,]\d+)?\s*(?:ml|oz)\b/gi,
  /\b(?:spray|vaporizador|vapo)\b/gi,
];

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "Perfume Mujer Pour Femme Edp 100 Ml" de Moncler → "Pour Femme". */
export function shortName(name: string, brand = "") {
  let value = ` ${name} `;
  if (brand && brand !== "Sin marca") {
    value = value.replace(new RegExp(`(^|\\s)${escapeRegExp(brand)}(?=\\s|$)`, "gi"), " ");
    // "Antonio Banderas" suele aparecer como "Banderas" al final del nombre.
    const tokens = brand.split(/\s+/).filter(token => token.length >= 5);
    if (tokens.length > 1) {
      const last = tokens.at(-1)!;
      value = value.replace(new RegExp(`\\s${escapeRegExp(last)}\\s*$`, "i"), " ");
    }
  }
  for (const pattern of NOISE) value = value.replace(pattern, " ");
  // "Lucky Number 6 EDP 30 ml de Liz Claiborne" deja un "de" suelto al final.
  value = value.replace(/\s+/g, " ").replace(/\s+de\s*$/i, "").replace(/[\s\-–|·,.:]+$/g, "").replace(/^[\s\-–|·,.:]+/g, "").trim();
  if (value.length < 2) return name.trim();
  // Respeta mayúsculas originales salvo que todo venga en mayúsculas.
  return value === value.toUpperCase() && /[A-Z]{4}/.test(value)
    ? value.toLowerCase().replace(/(^|\s)\S/g, letter => letter.toUpperCase())
    : value;
}

export function concentrationLabel(name: string) {
  if (/\b(?:edp|eau de parfum)\b/i.test(name)) return "EDP";
  if (/\b(?:edt|eau de toilette)\b/i.test(name)) return "EDT";
  if (/\b(?:edc|eau de cologne)\b/i.test(name)) return "EDC";
  if (/\bextrait\b/i.test(name)) return "Extrait";
  if (/\bparfum\b/i.test(name)) return "Parfum";
  return "";
}

export function sizeLabel(unit = "", name = "") {
  const match = `${unit} ${name}`.match(/(\d+(?:[.,]\d+)?)\s*ml\b/i);
  return match ? `${match[1].replace(",", ".")} ml` : "";
}

export function genderLabel(gender = "") {
  if (gender === "Masculino") return "Hombre";
  if (gender === "Femenino") return "Mujer";
  if (gender === "Unisex") return "Unisex";
  return "";
}

export function segmentLabel(brand: string) {
  const segment = perfumeSegmentForBrand(brand);
  return segment === "arabic" ? "Árabe" : segment === "niche" ? "Nicho" : "Diseñador";
}

/** "EDP · 100 ml · Mujer" con solo lo que se conoce. */
export function metaLine(product: { name: string; unit?: string; gender?: string }) {
  return [concentrationLabel(product.name), sizeLabel(product.unit, product.name), genderLabel(product.gender)].filter(Boolean).join(" · ");
}

export type OfferSummary = {
  /** Tienda más barata con stock (o la más barata si todas están agotadas). */
  best: ApiPrice | null;
  /** Segunda tienda más barata con stock. */
  next: ApiPrice | null;
  /** Hasta 3 tiendas con stock que siguen a la más barata, de menor a mayor precio. */
  others: ApiPrice[];
  /** best → next. 0 si no hay dos tiendas con stock. */
  savings: number;
  storeCount: number;
  /** Agotado solo si TODAS las tiendas informan sin stock. */
  soldOut: boolean;
};

export function summarizeOffers(prices: ApiPrice[] = [], matchedStores?: number): OfferSummary {
  const byStore = new Map<string, ApiPrice>();
  for (const price of prices) {
    if (!(price.price > 0)) continue;
    const key = price.storeName;
    const current = byStore.get(key);
    const better = !current
      || (current.available === false && price.available !== false)
      || ((current.available === false) === (price.available === false) && price.price < current.price);
    if (better) byStore.set(key, price);
  }
  const offers = [...byStore.values()];
  const inStock = offers.filter(price => price.available !== false).sort((a, b) => a.price - b.price);
  const soldOut = offers.length > 0 && inStock.length === 0;
  const best = inStock[0] ?? [...offers].sort((a, b) => a.price - b.price)[0] ?? null;
  const next = inStock[1] ?? null;
  return {
    best,
    next,
    others: best && best.available !== false ? inStock.slice(1, 4) : [],
    savings: best && next ? next.price - best.price : 0,
    storeCount: Math.max(matchedStores ?? 0, offers.length),
    soldOut,
  };
}

export const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
