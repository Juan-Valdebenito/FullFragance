"use client";

import { useEffect, useId, useRef, useState } from "react";
import { money } from "../domain/display";
import styles from "./catalogV2.module.css";

const PRICE_MAX = 300_000;
const PRICE_STEP = 5_000;
const SIZES = [30, 50, 75, 80, 100, 125, 150, 200];
const CONCENTRATIONS = ["EDT", "EDP", "Parfum"];
const POPULAR_BRANDS = 8;

export type DrawerFilters = {
  minPrice: string;
  maxPrice: string;
  size: string;
  concentration: string;
  brand: string;
  store: string;
  category: string;
  presentation: string;
  gender: string;
  comparison: "multiple" | "all";
};

type Props = {
  open: boolean;
  onClose: () => void;
  filters: DrawerFilters;
  facets: { brands: string[]; stores: string[]; categories: string[] };
  /** Marcas presentes en la página de resultados actual (datos reales). */
  visibleBrands: string[];
  total: number | null;
  loading: boolean;
  apply: (changes: Record<string, string | null>) => void;
  setComparison: (value: "multiple" | "all") => void;
  reset: () => void;
};

const digits = (value: string) => value.replace(/[^0-9]/g, "");
const formatPrice = (value: string) => (value ? money.format(Number(value)) : "");
const isMercadoLibre = (store: string) => /mercado\s*libre/i.test(store);

function Chip({ pressed, onClick, children, small = false }: { pressed: boolean; onClick: () => void; children: React.ReactNode; small?: boolean }) {
  return (
    <button type="button" className={`${styles.chip} ${small ? styles.chipSmall : ""}`} aria-pressed={pressed} onClick={onClick}>
      {children}{pressed && small ? " ✓" : ""}
    </button>
  );
}

/** Precio con dos manijas y dos campos; el campo se aplica al salir o con Enter. */
function PriceFilter({ min, max, apply }: { min: string; max: string; apply: Props["apply"] }) {
  const [draft, setDraft] = useState({ min, max });
  const [synced, setSynced] = useState(`${min}|${max}`);
  if (synced !== `${min}|${max}`) {
    setSynced(`${min}|${max}`);
    setDraft({ min, max });
  }
  const low = Math.min(Number(draft.min) || 0, PRICE_MAX);
  const high = Math.min(Number(draft.max) || PRICE_MAX, PRICE_MAX);
  const commit = (next = draft) => {
    if (next.min !== min || next.max !== max) apply({ minPrice: next.min || null, maxPrice: next.max || null });
  };
  return (
    <section className={styles.drawerSection} aria-labelledby="filter-price">
      <h3 id="filter-price">Precio</h3>
      <div className={styles.range} style={{ "--low": `${(low / PRICE_MAX) * 100}%`, "--high": `${(high / PRICE_MAX) * 100}%` } as React.CSSProperties}>
        <span className={styles.rangeTrack} aria-hidden="true" />
        <input
          type="range" min={0} max={PRICE_MAX} step={PRICE_STEP} value={low}
          aria-label="Precio mínimo" aria-valuetext={money.format(low)}
          onChange={event => setDraft(current => ({ ...current, min: Math.min(Number(event.target.value), high - PRICE_STEP) > 0 ? String(Math.min(Number(event.target.value), high - PRICE_STEP)) : "" }))}
          onPointerUp={() => commit()} onKeyUp={() => commit()}
        />
        <input
          type="range" min={0} max={PRICE_MAX} step={PRICE_STEP} value={high}
          aria-label="Precio máximo" aria-valuetext={high >= PRICE_MAX ? "Sin máximo" : money.format(high)}
          onChange={event => {
            const value = Math.max(Number(event.target.value), low + PRICE_STEP);
            setDraft(current => ({ ...current, max: value >= PRICE_MAX ? "" : String(value) }));
          }}
          onPointerUp={() => commit()} onKeyUp={() => commit()}
        />
      </div>
      <div className={styles.priceFields}>
        <label>Desde
          <input inputMode="numeric" placeholder="$0" value={formatPrice(draft.min)}
            onChange={event => setDraft(current => ({ ...current, min: digits(event.target.value) }))}
            onBlur={() => commit()} onKeyDown={event => { if (event.key === "Enter") commit(); }} />
        </label>
        <label>Hasta
          <input inputMode="numeric" placeholder="Sin máximo" value={formatPrice(draft.max)}
            onChange={event => setDraft(current => ({ ...current, max: digits(event.target.value) }))}
            onBlur={() => commit()} onKeyDown={event => { if (event.key === "Enter") commit(); }} />
        </label>
      </div>
    </section>
  );
}

export function FiltersDrawer({ open, onClose, filters, facets, visibleBrands, total, loading, apply, setComparison, reset }: Props) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [brandQuery, setBrandQuery] = useState("");
  // El efecto de foco no debe reiniciarse si el padre pasa otra función.
  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  // Foco al abrir, Escape para cerrar, foco atrapado dentro y sin scroll de fondo.
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") { event.preventDefault(); onCloseRef.current(); return; }
      if (event.key !== "Tab" || !panelRef.current) return;
      const focusable = [...panelRef.current.querySelectorAll<HTMLElement>("button:not([disabled]), input, select, a[href]")];
      const first = focusable[0];
      const last = focusable.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, [open]);

  if (!open) return null;

  const selectedStores = filters.store ? filters.store.split("|") : [];
  const stores = [...facets.stores].sort((a, b) => Number(isMercadoLibre(b)) - Number(isMercadoLibre(a)) || a.localeCompare(b, "es"));
  const query = brandQuery.trim().toLowerCase();
  const brandOptions = (query
    ? facets.brands.filter(brand => brand.toLowerCase().includes(query))
    : visibleBrands.filter(brand => facets.brands.includes(brand))
  ).filter(brand => brand !== filters.brand).slice(0, POPULAR_BRANDS);
  const toggle = (key: keyof DrawerFilters, value: string) => apply({ [key === "category" ? "cat" : key]: filters[key] === value ? null : value });

  return (
    <div className={styles.drawerRoot}>
      <div className={styles.drawerBackdrop} onClick={onClose} aria-hidden="true" />
      <div ref={panelRef} className={styles.drawer} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className={styles.drawerHeader}>
          <h2 id={titleId}>Más filtros</h2>
          <button ref={closeRef} type="button" className={styles.iconButton} aria-label="Cerrar filtros" onClick={onClose}>
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" /></svg>
          </button>
        </div>

        <div className={styles.drawerBody}>
          <PriceFilter min={filters.minPrice} max={filters.maxPrice} apply={apply} />

          <section className={styles.drawerSection} aria-labelledby="filter-format">
            <h3 id="filter-format">Presentación y concentración</h3>
            <div className={styles.chipWrap}>
              {SIZES.map(size => <Chip key={size} pressed={filters.size === String(size)} onClick={() => toggle("size", String(size))}>{size} ml</Chip>)}
              <span className={styles.chipDivider} aria-hidden="true" />
              {CONCENTRATIONS.map(value => <Chip key={value} pressed={filters.concentration === value} onClick={() => toggle("concentration", value)}>{value}</Chip>)}
              <span className={styles.chipDivider} aria-hidden="true" />
              <Chip pressed={filters.presentation === "individual"} onClick={() => toggle("presentation", "individual")}>Perfume individual</Chip>
              <Chip pressed={filters.presentation === "set"} onClick={() => toggle("presentation", "set")}>Set o kit</Chip>
            </div>
          </section>

          <section className={styles.drawerSection} aria-labelledby="filter-gender">
            <h3 id="filter-gender">Para quién</h3>
            <div className={styles.chipWrap}>
              {[["Masculino", "Hombre"], ["Femenino", "Mujer"], ["Unisex", "Unisex"]].map(([value, label]) => (
                <Chip key={value} pressed={filters.gender === value} onClick={() => toggle("gender", value)}>{label}</Chip>
              ))}
            </div>
          </section>

          <section className={styles.drawerSection} aria-labelledby="filter-brand">
            <h3 id="filter-brand">Marca</h3>
            <label className={styles.brandSearch}>
              <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="8.5" cy="8.5" r="6" /><path d="M13 13l5 5" /></svg>
              <input value={brandQuery} onChange={event => setBrandQuery(event.target.value)} placeholder={`Buscar entre ${facets.brands.length.toLocaleString("es-CL")} marcas`} aria-label="Buscar marca" />
            </label>
            <div className={styles.chipWrap}>
              {filters.brand && <Chip small pressed onClick={() => apply({ brand: null })}>{filters.brand}</Chip>}
              {brandOptions.map(brand => <Chip small key={brand} pressed={false} onClick={() => { apply({ brand }); setBrandQuery(""); }}>{brand}</Chip>)}
              {query && !brandOptions.length && <p className={styles.drawerHint}>No hay marcas con «{brandQuery.trim()}».</p>}
            </div>
          </section>

          {stores.length > 0 && (
            <fieldset className={styles.drawerSection}>
              <legend>Tienda</legend>
              <div className={styles.storeGrid}>
                {stores.map(store => (
                  <label key={store} className={styles.check}>
                    <input
                      type="checkbox"
                      checked={selectedStores.includes(store)}
                      onChange={event => {
                        const next = event.target.checked ? [...selectedStores, store] : selectedStores.filter(value => value !== store);
                        apply({ store: next.join("|") || null });
                      }}
                    />
                    {store}
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {(facets.categories.length > 1 || filters.category) && (
            <section className={styles.drawerSection} aria-labelledby="filter-category">
              <h3 id="filter-category">Categoría</h3>
              <div className={styles.chipWrap}>
                {facets.categories.map(category => <Chip key={category} pressed={filters.category === category} onClick={() => toggle("category", category)}>{category}</Chip>)}
              </div>
            </section>
          )}

          <section className={`${styles.drawerSection} ${styles.drawerSwitches}`}>
            <button
              type="button"
              role="switch"
              aria-checked={filters.comparison === "multiple"}
              className={styles.switchRow}
              onClick={() => setComparison(filters.comparison === "multiple" ? "all" : "multiple")}
            >
              <span>Solo perfumes en 2 o más tiendas</span>
              <span className={styles.switch} aria-hidden="true"><span /></span>
            </button>
          </section>
        </div>

        <div className={styles.drawerFooter}>
          <button type="button" className={styles.secondaryButton} onClick={reset}>Borrar todo</button>
          <button type="button" className={styles.primaryButton} onClick={onClose}>
            {loading || total === null ? "Ver resultados" : `Ver ${total.toLocaleString("es-CL")} resultados`}
          </button>
        </div>
      </div>
    </div>
  );
}
