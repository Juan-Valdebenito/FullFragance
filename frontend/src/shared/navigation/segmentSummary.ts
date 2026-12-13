import { api } from "@/shared/api/client";
import { perfumeSegments } from "@/features/catalog/domain/segment";

export type SegmentSummary = { value: string; label: string; hint: string | null };

const BRANDS_PER_SEGMENT = 3;
// El subtítulo debe caber entero bajo la pestaña (sin "…"): se agregan marcas
// mientras el texto no pase de este largo, siempre al menos una.
const HINT_MAX_CHARS = 30;

export function brandHint(brands: string[]) {
  const picked: string[] = [];
  for (const brand of brands.slice(0, BRANDS_PER_SEGMENT)) {
    if (picked.length && [...picked, brand].join(", ").length > HINT_MAX_CHARS) break;
    picked.push(brand);
  }
  return picked.length ? picked.join(", ") : null;
}
// Muestra suficiente para que las marcas más comparadas aparezcan varias veces.
const SAMPLE_SIZE = "48";

async function topBrands(segment: string) {
  const params = new URLSearchParams({ segment, comparison: "multiple", sort: "stores", pageSize: SAMPLE_SIZE });
  const result = await api.searchCatalog(params, { authenticated: false, next: { revalidate: 3600 } });
  const counts = new Map<string, number>();
  for (const item of result.items) {
    const brand = item.product.brand;
    if (!brand || brand === "Sin marca") continue;
    counts.set(brand, (counts.get(brand) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([brand]) => brand);
}

/**
 * Subtítulos de las categorías del header con datos reales del catálogo:
 * "Todos" lleva el conteo de perfumes comparables y cada segmento sus marcas
 * más comparadas. Se regenera cada hora; si la API no responde se omiten.
 */
export async function segmentSummaries(): Promise<SegmentSummary[]> {
  return Promise.all(perfumeSegments.map(async segment => {
    try {
      if (!segment.value) {
        const all = await api.searchCatalog(new URLSearchParams({ comparison: "multiple", pageSize: "1" }), { authenticated: false, next: { revalidate: 3600 } });
        return { value: "", label: segment.label, hint: all.total ? `${all.total.toLocaleString("es-CL")} perfumes` : null };
      }
      const brands = await topBrands(segment.value);
      return { value: segment.value, label: segment.label, hint: brandHint(brands) };
    } catch {
      return { value: segment.value, label: segment.label, hint: null };
    }
  }));
}
