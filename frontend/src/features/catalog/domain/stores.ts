import type { AffiliateLink } from "@/shared/api/types";

// Nombre visible de cada fuente de catálogo. Es la única tabla del frontend:
// al sumar una tienda nueva basta con agregarla aquí.
export const storeLabels: Record<string, string> = {
  "falabella-cl": "Falabella",
  "ripley-cl": "Ripley",
  "alisha-cl": "Alisha Perfumes",
  "silk-cl": "Silk Perfumes",
  "elite-cl": "Elite Perfumes",
  "cosmetic-cl": "Cosmetic",
  "paris-cl": "Paris",
  "abc-cl": "ABC",
  "preunic-cl": "Preunic",
  "lodoro-cl": "L'Odoro",
  "leparis-cl": "Le Paris Parfums",
  "dreams-cl": "Dreams Parfums",
  "hites-cl": "Hites",
  "avinari-cl": "Avinari",
};

export function storeLabel(source: string) {
  return storeLabels[source] ?? source.replace(/-cl$/, "");
}

/** Enlaces de Mercado Libre que muestra un perfume; sin ninguno, no lleva esa fila. */
export function mercadoLibreLinks<T extends Pick<AffiliateLink, "active" | "productId">>(links: T[] | null | undefined): T[] {
  return (links ?? []).filter(link => link.active && link.productId);
}

// Tiendas que pagan por aparecer destacadas en el comparador. No afecta el
// orden ni el precio mostrado, solo agrega la etiqueta "Tienda colaboradora"
// junto a su nombre. Se identifican por storeId (el que trae cada ApiPrice),
// no por el "source" interno del scraper.
const COLLABORATOR_STORE_IDS = new Set(["avinari-online"]);

export function isCollaboratorStore(storeId?: string | null) {
  return Boolean(storeId && COLLABORATOR_STORE_IDS.has(storeId));
}
