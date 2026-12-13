const FILTER_KEYS = ["brand", "cat", "gender", "minPrice", "maxPrice", "store", "presentation", "segment", "size", "concentration", "minStores", "sort", "page"];

/** Canonical request shared by SSR and hydration: only the visible page. */
export function catalogRequest(params: URLSearchParams) {
  const result = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = params.get(key);
    if (value) result.set(key, value);
  }
  const query = params.get("q") || "";
  const comparison = params.get("comparison");
  result.set("comparison", comparison === "all" || comparison === "multiple" ? comparison : query ? "all" : "multiple");
  if (query) result.set("q", query);
  result.set("pageSize", "12");
  return result;
}
