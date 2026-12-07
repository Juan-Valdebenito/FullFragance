import { safeReturnPath } from "./safeReturnPath";

// El filtro desde el que se abrió una ficha se guarda aquí y no en la URL
// (?back=...): así cada perfume tiene una sola URL para Google en vez de una
// por cada marca o filtro que lo enlaza.
const KEY = "fullfragance_catalog_return";

export function rememberCatalogReturn(path: string) {
  try { sessionStorage.setItem(KEY, path); } catch { /* modo privado o sin storage */ }
}

export function readCatalogReturn(fallback: string) {
  try { return safeReturnPath(sessionStorage.getItem(KEY), fallback); } catch { return fallback; }
}
