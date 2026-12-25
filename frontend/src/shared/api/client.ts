import type { ApiNote, CatalogStats, Comparison, Recommendation, SyncJob, User } from "./types";

// Cuando se abre la web desde otro equipo, localhost es ese equipo y no el
// computador que ejecuta el backend. Sin variable de entorno, conservamos el
// hostname actual y sólo cambiamos al puerto de la API.
export function apiUrl() {
  const configured = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
  // Ruta relativa (proxy de desarrollo, ver app/api-proxy): en el navegador
  // va al mismo origen; en el servidor hay que darle el host de Next.
  if (configured?.startsWith("/")) {
    return typeof window !== "undefined" ? configured : `http://localhost:${process.env.PORT ?? 3001}${configured}`;
  }
  if (configured) return configured;
  if (typeof window !== "undefined") return `${window.location.protocol}//${window.location.hostname}:3000/api`;
  return "http://localhost:3000/api";
}
const TOKEN_KEY = "fullfragrance_token";
type RequestOptions = RequestInit & { authenticated?: boolean };
export class ApiError extends Error { constructor(message: string, public status: number, public captchaRequired = false, public retryAfter = 0) { super(message); } }
export type AdminLoginResult = { user?: User; pendingToken?: string; enrollmentRequired?: boolean; manualKey?: string; qrCode?: string; recoveryCodes?: string[] };
export type FailedLoginAttempt = { timestamp: string; email: string; ip: string; reason: string };
function hasSession() {
  if (typeof window === "undefined") return false;
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be disabled. */ }
  return document.cookie.split("; ").includes("fullfragance_session_present=1");
}
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers = new Headers(options.headers); headers.set("Content-Type", "application/json");
  // Next never inlines non-NEXT_PUBLIC environment variables in browser code.
  // Only server execution attaches this credential, including static builds
  // and revalidation where there is no incoming visitor request.
  headers.delete("X-Internal-Token");
  if (typeof window === "undefined" && process.env.API_INTERNAL_TOKEN) {
    headers.set("X-Internal-Token", process.env.API_INTERNAL_TOKEN);
  }
  const privateEndpoint = /^\/(auth|users|scrapers)\//.test(path) || /^\/dupes(?:\/|$)/.test(path) ||
    /^\/analytics\/(metrics|ad-revenue)/.test(path) || /^\/affiliates\/admin/.test(path) || /^\/reviews\/admin/.test(path) || /^\/season\/admin/.test(path) || /^\/health\/admin/.test(path) || path === "/prices?q=";
  const browserSession = typeof window !== "undefined" && options.authenticated !== false && privateEndpoint;
  if (browserSession) headers.set("x-fullfragance-request", "1");
  let response: Response;
  try { response = await fetch(`${browserSession ? "/session-api" : apiUrl()}${path}`, { ...options, headers, ...(headers.has("X-Internal-Token") ? { redirect: "error" as const } : {}) }); } catch { throw new ApiError("No se pudo conectar con el servidor. Comprueba que el backend esté iniciado.", 0); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(data.error ?? "Ocurrió un error inesperado.", response.status, data.captchaRequired === true, Number(response.headers.get("retry-after") || 0));
  return data as T;
}
function saveSession(data: { user: User }) {
  try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be disabled. */ }
  if (!data.user) throw new ApiError("Completa el acceso administrativo en /admin/login.", 401);
  return data.user;
}
export const session = {
  hasToken: hasSession,
  clear: async () => {
    try { localStorage.removeItem(TOKEN_KEY); } catch { /* Storage may be disabled. */ }
    await request<void>("/auth/logout", { method: "POST", body: "{}" }).catch(() => undefined);
  },
};
export function productImageUrl(imageUrl?: string | null) {
  if (!imageUrl) return imageUrl;
  if (/https:\/\/(?:rimage|home)\.ripley\.cl\//i.test(imageUrl)) {
    return `${apiUrl()}/images/ripley?url=${encodeURIComponent(imageUrl)}`;
  }
  return imageUrl;
}
export function productImageCandidates(product: { imageUrl?: string | null; imageUrls?: string[] }) {
  return [...new Set([product.imageUrl, ...(product.imageUrls || [])]
    .map(productImageUrl)
    .filter((imageUrl): imageUrl is string => Boolean(imageUrl)))];
}
export const api = {
  adminLogin: (body: { email: string; password: string; captchaToken?: string }) => request<AdminLoginResult>("/auth/login", { method: "POST", body: JSON.stringify(body) }),
  adminGoogleLogin: (body: { credential: string }) => request<AdminLoginResult>("/auth/google", { method: "POST", body: JSON.stringify(body) }),
  verifyAdminTotp: (body: { pendingToken: string; code: string }) => request<AdminLoginResult>("/auth/totp", { method: "POST", body: JSON.stringify(body) }),
  failedLoginAttempts: () => request<{ attempts: FailedLoginAttempt[] }>("/auth/failed-attempts", { cache: "no-store" }).then(data => data.attempts),
  productDupes: (id: string, init?: RequestOptions) => request<import("./types").DupeResult>(`/catalog/dupes/${encodeURIComponent(id)}`, { ...init, cache: "no-store" }),
  adminDupes: () => request<{ relations: import("./types").DupeRelation[] }>("/dupes", { cache: "no-store" }),
  saveDupe: (entry: import("./types").DupeRelation) => request<{ relation: import("./types").DupeRelation }>(entry.id ? `/dupes/${encodeURIComponent(entry.id)}` : "/dupes", { method: entry.id ? "PUT" : "POST", body: JSON.stringify(entry) }),
  login: (body: { email: string; password: string; captchaToken?: string }) => request<{ user: User }>("/auth/login", { method: "POST", body: JSON.stringify(body) }).then(saveSession),
  register: (body: { name: string; email: string; password: string }) => request<{ user: User }>("/auth/register", { method: "POST", body: JSON.stringify(body) }).then(saveSession),
  loginWithGoogle: (payload: { credential: string }) => request<{ user: User }>("/auth/google", { method: "POST", body: JSON.stringify(payload) }).then(saveSession),
  me: () => request<{ user: User }>("/auth/me").then(data => data.user),
  updateProfile: (body: { name: string }) => request<{ user: User }>("/users/me/profile", { method: "PUT", body: JSON.stringify(body) }).then(data => data.user),
  changePassword: (body: { currentPassword: string; newPassword: string }) => request<{ message: string }>("/users/me/password", { method: "PUT", body: JSON.stringify(body) }),
  deleteAccount: (confirmation: string) => request<void>("/users/me", { method: "DELETE", body: JSON.stringify({ confirmation }) }),
  // Catálogo completo: sólo para el panel admin (el backend exige rol admin).
  comparisons: (query = "") => request<{ comparison: Comparison[] }>(`/prices?q=${encodeURIComponent(query)}`).then(data => data.comparison),
  // The endpoint accepts at most 200 IDs. Sequential batches avoid bursts and
  // ensure missing-product cleanup never mistakes truncated results for deletions.
  comparisonsByIds: async (ids: string[]) => {
    const unique = [...new Set(ids)];
    const items: Comparison[] = [];
    for (let offset = 0; offset < unique.length; offset += 200) {
      const batch = unique.slice(offset, offset + 200);
      const data = await request<{ comparison: Comparison[] }>(`/prices?ids=${batch.map(encodeURIComponent).join(",")}`);
      items.push(...data.comparison);
    }
    return [...new Map(items.map(item => [item.product.id, item])).values()];
  },
  similarProducts: (productId: string) => request<{ items: Comparison[] }>(`/catalog/similar/${encodeURIComponent(productId)}`).then(data => data.items),
  suggest: (query: string, signal?: AbortSignal) => request<import("./types").SuggestResult>(`/catalog/suggest?q=${encodeURIComponent(query)}`, { signal, authenticated: false }),
  searchCatalog: (params: URLSearchParams, init?: RequestOptions) => request<import("./types").CatalogSearchResult>(`/catalog/search?${params.toString()}`, init),
  assistantSearch: (query: string, limit: number, signal?: AbortSignal) => request<import("./types").AssistantResult[]>(`/assistant/search?q=${encodeURIComponent(query)}&limit=${limit}`, { signal, authenticated: false }),
  // La ficha incluye enlaces activables y precios manuales: una visita nueva
  // debe reflejar las ediciones del administrador. El catálogo sigue cacheado
  // en memoria del backend y la página conserva el reintento para crawlers.
  productPrices: (productId: string, init?: RequestOptions) => request<import("./types").ProductDetailResult>(`/prices/${productId}`, { ...init, cache: "no-store" }),
  adminAffiliateLinks: () => request<{ links: import("./types").AffiliateLink[]; report: import("./types").AffiliateMatch[] }>("/affiliates/admin", { cache: "no-store" }),
  saveAffiliateLink: (link: Omit<import("./types").AffiliateLink, "id" | "priceUpdatedAt"> & { id?: string }) => request<{ link: import("./types").AffiliateLink }>(`/affiliates/admin${link.id ? `/${encodeURIComponent(link.id)}` : ""}`, { method: link.id ? "PUT" : "POST", body: JSON.stringify(link) }),
  // Ids vigentes del catálogo (sin aliases), cacheados una hora.
  catalogIds: () => request<{ ids: string[] }>("/catalog/ids?minStores=1", { authenticated: false, next: { revalidate: 3600 } }).then(data => data.ids),
  notes: () => request<{ notes: ApiNote[] }>("/catalog/notes").then(data => data.notes),
  // Las páginas de servidor que muestran cifras del catálogo se regeneran cada hora.
  catalogStats: () => request<CatalogStats>("/catalog/stats", { authenticated: false, next: { revalidate: 3600 } }),
  trackPageView: (page: string) => request<void>("/analytics/page-view", { method: "POST", body: JSON.stringify({ page }), authenticated: false }),
  adminMetrics: () => request<{ metrics: import("./types").AdminMetrics }>("/analytics/metrics").then(data => data.metrics),
  adminHealth: (refresh = false) => request<{ health: import("./types").AdminHealth }>(`/health/admin${refresh ? "?refresh=1" : ""}`).then(data => data.health),
  setAdRevenue: (revenue: number) => request<{ metrics: import("./types").AdminMetrics }>("/analytics/ad-revenue", { method: "PUT", body: JSON.stringify({ revenue }) }).then(data => data.metrics),
  featuredProducts: () => request<{ products: import("./types").ApiProduct[] }>("/catalog/featured").then(data => data.products),
  dealsOfDay: () => request<{ deals: import("./types").DealOfDay[] }>("/catalog/deals-of-day").then(data => data.deals),
  priceDrops: () => request<{ drops: import("./types").PriceDrop[] }>("/catalog/price-drops").then(data => data.drops),
  dealOfDay: () => request<{ deal: import("./types").ApiProduct; minPrice: number; maxPrice: number; savings: number; savingsPct: number }>("/catalog/deal-of-day"),
  syncFalabellaPerfumes: () => request<{ job: SyncJob }>("/scrapers/falabella/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncRipleyPerfumes: () => request<{ job: SyncJob }>("/scrapers/ripley/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncAlishaPerfumes: () => request<{ job: SyncJob }>("/scrapers/alisha/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncSilkPerfumes: () => request<{ job: SyncJob }>("/scrapers/silk/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncElitePerfumes: () => request<{ job: SyncJob }>("/scrapers/elite/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncCosmeticPerfumes: () => request<{ job: SyncJob }>("/scrapers/cosmetic/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncAvinariPerfumes: () => request<{ job: SyncJob }>("/scrapers/avinari/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncParisPerfumes: () => request<{ job: SyncJob }>("/scrapers/paris/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncAbcPerfumes: () => request<{ job: SyncJob }>("/scrapers/abc/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncPreunicPerfumes: () => request<{ job: SyncJob }>("/scrapers/preunic/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncLodoroPerfumes: () => request<{ job: SyncJob }>("/scrapers/lodoro/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncLeparisPerfumes: () => request<{ job: SyncJob }>("/scrapers/leparis/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncDreamsPerfumes: () => request<{ job: SyncJob }>("/scrapers/dreams/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncHitesPerfumes: () => request<{ job: SyncJob }>("/scrapers/hites/sync-perfumes", { method: "POST", body: JSON.stringify({ fullCatalog: true }) }),
  syncJob: (jobId: string) => request<{ job: SyncJob }>(`/scrapers/sync-jobs/${jobId}`).then(data => data.job),
  saveQuiz: (scores: Record<string, number>) => request<{ recommendations: Recommendation[] }>("/users/me/scent-quiz", { method: "POST", body: JSON.stringify({ scores }) }),
  recommendations: () => request<{ source: string; recommendations: Recommendation[] }>("/users/me/recommendations"),
  reviews: () => request<{ reviews: import("./types").Review[] }>("/reviews", { authenticated: false, cache: "no-store" }).then(data => data.reviews),
  submitReview: (body: { name: string; body: string; website: string }) => request<{ message: string }>("/reviews", { method: "POST", body: JSON.stringify(body), authenticated: false }),
  adminReviews: () => request<{ pending: import("./types").Review[]; approved: import("./types").Review[] }>("/reviews/admin"),
  approveReview: (id: string) => request<{ review: import("./types").Review }>(`/reviews/admin/${encodeURIComponent(id)}/approve`, { method: "POST", body: "{}" }),
  deleteReview: (id: string) => request<void>(`/reviews/admin/${encodeURIComponent(id)}`, { method: "DELETE", body: "{}" }),
  // Temporada festiva del sitio: la lee cualquiera, sólo el admin la cambia.
  season: () => request<{ season: import("@/features/seasons/domain/seasons").SeasonSetting }>("/season", { authenticated: false, cache: "no-store" }).then(data => data.season),
  saveSeason: (body: { mode: import("@/features/seasons/domain/seasons").SeasonMode; theme: import("@/features/seasons/domain/seasons").SeasonChoice }) => request<{ season: import("@/features/seasons/domain/seasons").SeasonSetting }>("/season/admin", { method: "PUT", body: JSON.stringify(body) }).then(data => data.season),
  toggleFavorite: (productId: string) => request<{ favorites: string[] }>(`/users/me/favorites/${productId}`, { method: "POST" }),
};
