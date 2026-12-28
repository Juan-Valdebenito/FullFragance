"use client";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams, usePathname } from "next/navigation";
import { api, ApiError, productImageCandidates, productImageUrl } from "@/shared/api/client";
import type { CatalogSearchResult, Comparison } from "@/shared/api/types";
import { useOptionalSession } from "@/shared/auth/SessionContext";
import { AdSidebarLayout } from "@/shared/components/AdSidebarLayout";
import { rememberCatalogReturn } from "@/shared/navigation/catalogReturn";
import type { Product } from "../domain/product";
import { storeLabels } from "../domain/stores";
import { isPerfumeSegment, perfumeSegments } from "../domain/segment";
import { catalogRequest } from "../domain/catalogRequest";
import { money } from "../domain/display";
import { isReturningVisitor } from "../domain/watch";
import { CatalogCard, CatalogCardSkeleton } from "./CatalogCard";
import { FiltersDrawer } from "./FiltersDrawer";
import { SinceLastVisit } from "./SinceLastVisit";
import styles from "./catalogV2.module.css";

const PRODUCTS_PER_PAGE = 12;
type SortMode = "recommended" | "price" | "price-desc" | "savings" | "stores" | "name" | "name-desc";
const SORT_LABELS: Record<SortMode, string> = {
  recommended: "Mejor comparación",
  savings: "Mayor ahorro",
  price: "Precio más bajo",
  "price-desc": "Precio más alto",
  stores: "Más tiendas",
  name: "Nombre: A a Z",
  "name-desc": "Nombre: Z a A",
};
const SECTION_TITLES: Partial<Record<SortMode, string>> = {
  savings: "Mayor ahorro hoy",
  price: "Los más baratos",
  stores: "En más tiendas",
};

const noSubscription = () => () => {};

export function toProduct(item: Comparison): Product {
  // Primero las tiendas con stock: una tienda agotada no puede quedar como la
  // más barata de la tarjeta.
  const pricesByChain = [...item.prices]
    .sort((a, b) => Number(b.available !== false) - Number(a.available !== false) || a.price - b.price)
    .filter((price, priceIndex, prices) =>
      prices.findIndex(candidate => candidate.storeName === price.storeName) === priceIndex
    );
  // Dos ofertas bastan para decidir si vale la pena abrir el detalle; el resto
  // queda resumido para que la grilla permita comparar más perfumes por vista.
  const cheapestByChain = pricesByChain.slice(0, 2);
  // La etiqueta dice si el perfume se puede comparar. Antes un perfume de una
  // sola tienda mostraba sólo el nombre de la tienda y parecía una comparación.
  const storeCount = item.product.matchedStores ?? pricesByChain.length;
  const singleStore = pricesByChain[0]?.storeName ?? (item.product.source ? storeLabels[item.product.source] : undefined);
  const badge =
    storeCount > 1
      ? `En ${storeCount} tiendas`
      : item.product.priceIsMock
      ? "Precio demo"
      : singleStore
      ? `Solo en ${singleStore}`
      : "Solo en 1 tienda";
  return {
    id: item.product.id,
    aliases: item.product.aliases,
    available: item.product.available,
    brand: item.product.brand,
    name: item.product.name,
    size: item.product.unit,
    // "Perfumes" es la única categoría del catálogo y no aporta en el card.
    notes: item.product.category && item.product.category !== "Perfumes" ? [item.product.category] : [],
    image: productImageUrl(item.product.imageUrl),
    imageCandidates: productImageCandidates(item.product),
    prices: cheapestByChain.map((price, priceIndex) => ({
      id: price.storeId,
      store: price.storeName,
      price: money.format(price.price),
      offer: priceIndex === 0,
    })),
    extraStoreCount: Math.max(0, pricesByChain.length - cheapestByChain.length),
    badge,
    badgeTone: storeCount > 1 ? "compared" : "single",
  };
}


type Shortcut = { label: string; changes: Record<string, string | null>; isOn: (params: URLSearchParams) => boolean };
const GENDER_SHORTCUTS: Shortcut[] = [
  { label: "Para él", changes: { gender: "Masculino" }, isOn: p => p.get("gender") === "Masculino" },
  { label: "Para ella", changes: { gender: "Femenino" }, isOn: p => p.get("gender") === "Femenino" },
  { label: "Unisex", changes: { gender: "Unisex" }, isOn: p => p.get("gender") === "Unisex" },
];
const VALUE_SHORTCUTS: Shortcut[] = [
  { label: "Bajo $30.000", changes: { minPrice: null, maxPrice: "30000" }, isOn: p => !p.get("minPrice") && p.get("maxPrice") === "30000" },
  { label: "$30 – 60 mil", changes: { minPrice: "30000", maxPrice: "60000" }, isOn: p => p.get("minPrice") === "30000" && p.get("maxPrice") === "60000" },
  { label: "100 ml", changes: { size: "100" }, isOn: p => p.get("size") === "100" },
  { label: "En 5+ tiendas", changes: { minStores: "5" }, isOn: p => p.get("minStores") === "5" },
  { label: "Mayor ahorro", changes: { sort: "savings" }, isOn: p => p.get("sort") === "savings" },
];

export function CatalogExplorer({
  initialResult = null,
  initialSearchKey,
}: {
  initialResult?: CatalogSearchResult | null;
  initialSearchKey?: string;
}) {
  const optionalSession = useOptionalSession();
  const user = optionalSession?.user ?? null;
  const isAdmin = user?.role === "admin";

  const pathname = usePathname();
  const searchParams = useSearchParams();

  // ── Estado desde la URL ─────────────────────────────────────────────────
  const urlQuery    = searchParams.get("q")      ?? "";
  const brand       = searchParams.get("brand")  ?? "";
  const category    = searchParams.get("cat")    ?? "";
  const gender      = searchParams.get("gender") ?? "";
  const minPriceParam = searchParams.get("minPrice") ?? "";
  const maxPriceParam = searchParams.get("maxPrice") ?? "";
  const store = searchParams.get("store") ?? "";
  const presentation = searchParams.get("presentation") ?? "";
  const size = searchParams.get("size") ?? "";
  const concentration = searchParams.get("concentration") ?? "";
  const minStores = searchParams.get("minStores") ?? "";
  // Por defecto se muestran los perfumes comparables (2+ tiendas), que es lo que
  // promete el sitio. Con una búsqueda de texto se muestran todos: quien busca
  // un perfume puntual espera encontrarlo aunque esté en una sola tienda.
  const comparisonParam = searchParams.get("comparison") ?? "";
  const defaultComparison = urlQuery ? "all" : "multiple";
  const comparison: "multiple" | "all" = comparisonParam === "multiple" || comparisonParam === "all" ? comparisonParam : defaultComparison;
  const segmentParam = searchParams.get("segment") ?? "";
  const segment = isPerfumeSegment(segmentParam) ? segmentParam : "";
  const sortParam = searchParams.get("sort") ?? "recommended";
  const sort: SortMode = sortParam in SORT_LABELS ? sortParam as SortMode : "recommended";

  // ── Datos ───────────────────────────────────────────────────────────────
  const [result, setResult] = useState<CatalogSearchResult | null>(initialResult);
  const [loading, setLoading] = useState(!initialResult);
  const [error, setError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pageInput, setPageInput] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [retryUntil, setRetryUntil] = useState(0);
  const hydratedKey = useRef(initialResult ? initialSearchKey : undefined);
  useEffect(() => {
    if (!retryUntil) return;
    const timer = window.setTimeout(() => setRetryUntil(0), Math.max(0, retryUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryUntil]);
  const returning = useSyncExternalStore(noSubscription, isReturningVisitor, () => true);

  // Filtros, orden y paginación se resuelven en el backend: sólo viaja la página
  // visible. La clave reúne los parámetros de la URL que afectan el resultado.
  const searchKey = useMemo(() => {
    const params = new URLSearchParams(searchParams);
    if (urlQuery) params.set("q", urlQuery);
    return catalogRequest(params).toString();
  }, [searchParams, urlQuery]);

  const [loadedKey, setLoadedKey] = useState<string | null>(initialResult ? initialSearchKey ?? null : "");
  const pending = loading || (loadedKey !== null && loadedKey !== searchKey);

  useEffect(() => {
    if (hydratedKey.current === searchKey && attempt === 0) return;
    let cancelled = false;
    const controller = new AbortController();
    // Espera breve para agrupar cambios seguidos (ej. escribir un precio).
    const timeout = window.setTimeout(async () => {
      hydratedKey.current = undefined;
      try {
        const data = await api.searchCatalog(new URLSearchParams(searchKey), { signal: controller.signal });
        if (!cancelled) { setResult(data); setError(""); setLoadedKey(searchKey); }
      } catch (reason) {
        if (!cancelled) {
          const limited = reason instanceof ApiError && reason.status === 429;
          setError(limited ? "Estamos recibiendo muchas visitas. Espera un momento y vuelve a intentarlo; tus filtros siguen guardados." : "No se pudo cargar el catálogo. Vuelve a intentarlo en un momento.");
          if (limited) setRetryUntil(Date.now() + Math.max(1, reason.retryAfter || 30) * 1000);
          setLoadedKey(searchKey);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 150);
    return () => { cancelled = true; window.clearTimeout(timeout); controller.abort(); };
  }, [searchKey, attempt]);

  // ── URL ─────────────────────────────────────────────────────────────────
  const applyParams = useCallback((changes: Record<string, string | null>, mode: "replace" | "push" = "replace") => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === "") params.delete(key);
      else params.set(key, value);
    }
    const query = params.toString();
    const url = query ? `${pathname}?${query}` : pathname;
    // replace para filtros (no crea entrada en historial), push para paginación.
    // Native history integrates with useSearchParams without rerunning SSR.
    if (mode === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, [pathname]);

  const setFilters = useCallback((changes: Record<string, string | null>) => applyParams({ ...changes, page: null }), [applyParams]);
  const setFilter = (key: string, value: string) => setFilters({ [key]: value || null });

  function goToPage(nextPage: number) {
    const clamped = Math.min(Math.max(nextPage, 1), totalPages);
    applyParams({ page: clamped === 1 ? null : String(clamped) }, "push");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function submitPageJump(e: FormEvent) {
    e.preventDefault();
    const target = Number.parseInt(pageInput, 10);
    if (Number.isFinite(target) && target > 0) goToPage(target);
    setPageInput("");
  }

  /** El filtro de comparación sólo queda en la URL si difiere del valor por defecto */
  const setComparison = useCallback((value: "multiple" | "all") => {
    setFilters({ comparison: value === defaultComparison ? null : value });
  }, [setFilters, defaultComparison]);

  const resetFilters = useCallback(() => {
    setFilters({ brand: null, cat: null, gender: null, minPrice: null, maxPrice: null, store: null, presentation: null, comparison: null, segment: null, size: null, concentration: null, minStores: null, sort: null });
  }, [setFilters]);

  function rememberCurrentFilters() {
    const currentParams = searchParams.toString();
    rememberCatalogReturn(`/dashboard${currentParams ? `?${currentParams}` : ""}`);
  }

  // Si el texto traía intención ("perfume de hombre", "nicho bajo 50 mil") el
  // backend la aplicó como filtros: se pasan a la URL para que se vean en los
  // controles y se puedan quitar, y la búsqueda queda solo con el texto.
  useEffect(() => {
    if (!result?.intent?.length) return;
    const changes: Record<string, string | null> = { q: result.text || null, page: null };
    for (const chip of result.intent) changes[chip.key] = chip.value;
    applyParams(changes);
  }, [result, applyParams]);

  // ── Resultado ───────────────────────────────────────────────────────────
  const brands       = result?.facets.brands ?? [];
  const categories   = result?.facets.categories ?? [];
  const stores       = result?.facets.stores ?? [];
  const total        = result?.total ?? 0;
  const totalPages   = result?.totalPages ?? 1;
  const currentPage  = result?.page ?? 1;
  const items        = useMemo(() => result?.items ?? [], [result]);
  const comparableTotal = result?.comparableTotal ?? 0;
  const correctedQuery = result?.correctedQuery ?? null;
  const unfilteredTotal = result?.unfilteredTotal ?? 0;
  const visibleBrands = useMemo(() => [...new Set(items.map(item => item.product.brand))].filter(name => name && name !== "Sin marca"), [items]);
  const activeSegment = perfumeSegments.find(option => option.value === segment) ?? perfumeSegments[0];
  const activeFilters = [
    brand && { label: `Marca: ${brand}`, clear: () => setFilter("brand", "") },
    store && { label: `Tienda: ${store.split("|").join(", ")}`, clear: () => setFilter("store", "") },
    gender && { label: gender === "Masculino" ? "Para él" : gender === "Femenino" ? "Para ella" : "Unisex", clear: () => setFilter("gender", "") },
    minPriceParam && { label: `Desde ${money.format(Number(minPriceParam))}`, clear: () => setFilter("minPrice", "") },
    maxPriceParam && { label: `Hasta ${money.format(Number(maxPriceParam))}`, clear: () => setFilter("maxPrice", "") },
    size && { label: `${size} ml`, clear: () => setFilter("size", "") },
    concentration && { label: concentration, clear: () => setFilter("concentration", "") },
    minStores && { label: `En ${minStores}+ tiendas`, clear: () => setFilter("minStores", "") },
    category && { label: category, clear: () => setFilter("cat", "") },
    presentation && { label: presentation === "set" ? "Set o kit" : "Perfume individual", clear: () => setFilter("presentation", "") },
    segment && { label: activeSegment.label, clear: () => setFilter("segment", "") },
    comparison !== defaultComparison && { label: comparison === "all" ? "Todos los perfumes" : "Solo comparables", clear: () => setComparison(defaultComparison) },
  ].filter(Boolean) as { label: string; clear: () => void }[];
  // Filtros que viven en el panel (los atajos se ven marcados en su fila).
  const drawerCount = [brand, store, category, presentation, concentration, comparison !== defaultComparison,
    size && size !== "100", (minPriceParam || maxPriceParam) && !VALUE_SHORTCUTS.slice(0, 2).some(shortcut => shortcut.isOn(searchParams))].filter(Boolean).length;

  const pageNumbers = useMemo(() => {
    const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
    return Array.from({ length: Math.min(5, totalPages) }, (_, i) => start + i);
  }, [currentPage, totalPages]);

  const firstShown = Math.min((currentPage - 1) * PRODUCTS_PER_PAGE + 1, total);
  const lastShown = Math.min(currentPage * PRODUCTS_PER_PAGE, total);
  const unfiltered = !urlQuery && activeFilters.length === 0;
  const sectionTitle = urlQuery
    ? <>Resultados para «{correctedQuery ?? urlQuery}»</>
    : SECTION_TITLES[sort] ?? (segment ? activeSegment.title : "Todos los perfumes");

  function toggleShortcut(shortcut: Shortcut) {
    const on = shortcut.isOn(searchParams);
    setFilters(Object.fromEntries(Object.entries(shortcut.changes).map(([key, value]) => [key, on ? null : value])));
  }

  const renderShortcut = (shortcut: Shortcut) => (
    <button key={shortcut.label} type="button" className={styles.chip} aria-pressed={shortcut.isOn(searchParams)} onClick={() => toggleShortcut(shortcut)}>
      {shortcut.label}
    </button>
  );

  return (
    <>
      {/* Atajos: una fila; en móvil se desliza y "Filtros" va primero. */}
      <div className={styles.band}>
        <div className={`container ${styles.bandInner}`} role="group" aria-label="Atajos de filtro">
          <span className={styles.bandLabel}>Atajos</span>
          <button
            type="button"
            className={`${styles.chip} ${styles.moreFilters}`}
            aria-haspopup="dialog"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(true)}
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" /><circle cx="7" cy="5" r="2" fill="var(--band-bg)" /><circle cx="13" cy="10" r="2" fill="var(--band-bg)" /><circle cx="9" cy="15" r="2" fill="var(--band-bg)" /></svg>
            <span className={styles.desktopOnly}>Más filtros</span>
            <span className={styles.mobileOnly}>Filtros</span>
            {drawerCount > 0 && <span className={styles.count}>{drawerCount}</span>}
          </button>
          {GENDER_SHORTCUTS.map(renderShortcut)}
          <span className={styles.chipDivider} aria-hidden="true" />
          {VALUE_SHORTCUTS.map(renderShortcut)}
        </div>
      </div>

      <AdSidebarLayout left={Boolean(result?.items.length)} right={Boolean(result?.items.length)}>
        <div className={styles.explorer} data-catalog-ready={pending ? undefined : ""} aria-busy={pending}>
          <header className={styles.intro}>
            <span className={styles.greeting}>{returning ? "Hola de nuevo" : "Bienvenido"}</span>
            <h1>¿Qué vas a oler hoy?</h1>
            <p aria-live="polite">
              {!result && loading
                ? "Consultando precios en las tiendas…"
                : unfiltered && comparison === "multiple"
                ? `${comparableTotal.toLocaleString("es-CL")} perfumes comparados en 2 o más tiendas. Cada día revisamos dónde están más baratos.`
                : `${total.toLocaleString("es-CL")} ${total === 1 ? "perfume coincide" : "perfumes coinciden"} con tu búsqueda.`}
            </p>
          </header>

          <SinceLastVisit />

          {isAdmin && (
            <p className={styles.adminNote}>
              Eres admin: la sincronización de las tiendas está en <Link prefetch={false} href="/admin/sincronizacion">Panel → Sincronización</Link>.
            </p>
          )}

          {correctedQuery && (
            <p className={styles.notice}>
              Mostramos resultados para <strong>{correctedQuery}</strong>. No encontramos «{urlQuery}» tal como se escribió.
            </p>
          )}

          {urlQuery && !brand && brands.length > 0 && brands.length <= 8 && (
            <div className={styles.inlineChips} aria-label="Marcas encontradas">
              <span>¿Buscabas la marca?</span>
              {brands.map(name => <button key={name} type="button" className={`${styles.chip} ${styles.chipSmall}`} onClick={() => setFilter("brand", name)}>{name}</button>)}
            </div>
          )}

          {activeFilters.length > 0 && (
            <div className={styles.inlineChips} aria-label="Filtros activos">
              <span>Filtros activos</span>
              {activeFilters.map(filter => (
                <button key={filter.label} type="button" className={`${styles.chip} ${styles.chipSmall} ${styles.removable}`} onClick={filter.clear} aria-label={`Quitar filtro ${filter.label}`}>
                  {filter.label} <span aria-hidden="true">×</span>
                </button>
              ))}
              <button type="button" className={styles.textButton} onClick={resetFilters}>Limpiar todo</button>
            </div>
          )}

          <div className={styles.toolbar}>
            <h2>
              <span className={styles.desktopOnly}>{sectionTitle}</span>
              <span className={styles.mobileOnly}>{result ? `${total.toLocaleString("es-CL")} perfumes` : "Perfumes"}</span>
            </h2>
            <label className={styles.sort}>
              <span className={styles.desktopOnly}>Ordenar por</span>
              <span className="srOnly">Ordenar perfumes</span>
              <select value={sort} onChange={e => setFilter("sort", e.target.value === "recommended" ? "" : e.target.value)}>
                {(Object.keys(SORT_LABELS) as SortMode[]).map(mode => <option key={mode} value={mode}>{SORT_LABELS[mode]}</option>)}
              </select>
            </label>
          </div>

          {!pending && unfilteredTotal > comparableTotal && comparison === "multiple" && (
            <p className={styles.notice}>
              <span>Ves los perfumes que están en 2 o más tiendas.</span>
              <button type="button" className={styles.textButton} onClick={() => setComparison("all")}>Ver todos ({unfilteredTotal.toLocaleString("es-CL")})</button>
            </p>
          )}

          {error ? (
            <div className={styles.empty} role="alert">
              <p>{error}</p>
              <button type="button" className={styles.secondaryButton} disabled={retryUntil > 0} onClick={() => { setError(""); setLoading(true); setAttempt(value => value + 1); }}>{retryUntil > 0 ? "Espera un momento para reintentar" : "Reintentar"}</button>
            </div>
          ) : !result && loading ? (
            <div className={styles.grid} aria-label="Cargando perfumes">
              {Array.from({ length: 6 }, (_, index) => <CatalogCardSkeleton key={index} />)}
            </div>
          ) : total === 0 && !pending ? (
            <div className={styles.empty}>
              <p>
                {urlQuery.trim()
                  ? `No encontramos perfumes para "${urlQuery.trim()}".`
                  : "Ningún perfume coincide con los filtros elegidos."}
              </p>
              {activeFilters.length > 0 && <button type="button" className={styles.secondaryButton} onClick={resetFilters}>Borrar filtros</button>}
            </div>
          ) : (
            <div className={`${styles.grid} ${pending ? styles.gridPending : ""}`}>
              {items.map(item => <CatalogCard key={item.product.id} item={item} onOpen={rememberCurrentFilters} />)}
            </div>
          )}

          {result && total > 0 && (
            <div className={styles.pager}>
              <span>Mostrando {firstShown.toLocaleString("es-CL")}–{lastShown.toLocaleString("es-CL")} de {total.toLocaleString("es-CL")}</span>
              {total > PRODUCTS_PER_PAGE && (
                <nav className={styles.pagination} aria-label="Páginas del catálogo">
                  <button type="button" onClick={() => goToPage(currentPage - 1)} disabled={currentPage === 1} aria-label="Página anterior">←</button>
                  {pageNumbers.map(n => (
                    <button type="button" key={n} onClick={() => goToPage(n)} aria-current={n === currentPage ? "page" : undefined} aria-label={`Página ${n}`}>{n}</button>
                  ))}
                  <button type="button" onClick={() => goToPage(currentPage + 1)} disabled={currentPage === totalPages} aria-label="Página siguiente">→</button>
                  <form className={styles.pageJump} onSubmit={submitPageJump}>
                    <label>
                      <span className="srOnly">Ir a la página (de {totalPages.toLocaleString("es-CL")})</span>
                      <input type="number" inputMode="numeric" min={1} max={totalPages} placeholder={`de ${totalPages.toLocaleString("es-CL")}`} value={pageInput} onChange={e => setPageInput(e.target.value)} />
                    </label>
                    <button type="submit" disabled={!pageInput}>Ir</button>
                  </form>
                </nav>
              )}
            </div>
          )}
        </div>
      </AdSidebarLayout>

      <FiltersDrawer
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        filters={{ minPrice: minPriceParam, maxPrice: maxPriceParam, size, concentration, brand, store, category, presentation, gender, comparison }}
        facets={{ brands, stores, categories }}
        visibleBrands={visibleBrands}
        total={result ? total : null}
        loading={pending}
        apply={setFilters}
        setComparison={setComparison}
        reset={resetFilters}
      />
    </>
  );
}
