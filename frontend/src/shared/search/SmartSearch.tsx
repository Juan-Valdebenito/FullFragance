"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { api, productImageCandidates } from "@/shared/api/client";
import type { IntentChip, SuggestProduct, SuggestResult } from "@/shared/api/types";
import { Icon } from "@/shared/components/Icon";
import { isPerfumeSegment, perfumeSegmentForBrand, perfumeSegments } from "@/features/catalog/domain/segment";
import { money, shortName } from "@/features/catalog/domain/display";
import styles from "./SmartSearch.module.css";

const MIN_CHARS = 2;
const DEBOUNCE_MS = 180;
const MAX_PRODUCTS = 4;
const MAX_QUERIES = 3;
const PLACEHOLDER = "Busca perfume o marca";

type Option =
  | { kind: "query"; id: string; text: string; segment?: string; label: "correction" | "query" | "segment" }
  | { kind: "product"; id: string; product: SuggestProduct }
  | { kind: "brand"; id: string; name: string }
  | { kind: "all"; id: string };

/**
 * URL del catálogo para una búsqueda: lo que el backend entendió como
 * intención ("hombre", "nicho", "bajo 30 mil") viaja como filtros normales,
 * así se ven en el catálogo y se pueden quitar.
 */
export function catalogUrl(text: string, chips: IntentChip[] = [], extra: Record<string, string> = {}) {
  const params = new URLSearchParams();
  if (text) params.set("q", text);
  for (const chip of chips) params.set(chip.key, chip.value);
  for (const [key, value] of Object.entries(extra)) if (value) params.set(key, value);
  const search = params.toString();
  return search ? `/dashboard?${search}` : "/dashboard";
}

const segmentName = (value: string) => perfumeSegments.find(segment => segment.value === value)?.label ?? "";

/** Resalta lo escrito dentro de la sugerencia, como los buscadores de tiendas. */
function Highlight({ text, query }: { text: string; query: string }) {
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (!query || index < 0) return <>{text}</>;
  return <>{text.slice(0, index)}<b>{text.slice(index, index + query.length)}</b>{text.slice(index + query.length)}</>;
}

export function SmartSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  // En el catálogo la barra muestra la búsqueda y la categoría activas.
  const onCatalog = pathname === "/dashboard";
  const urlQuery = onCatalog ? searchParams.get("q") ?? "" : "";
  const urlSegmentParam = onCatalog ? searchParams.get("segment") ?? "" : "";
  const urlSegment = isPerfumeSegment(urlSegmentParam) ? urlSegmentParam : "";
  const [value, setValue] = useState(urlQuery);
  const [segment, setSegment] = useState<string>(urlSegment);
  const [synced, setSynced] = useState(`${urlQuery}|${urlSegment}`);
  if (synced !== `${urlQuery}|${urlSegment}`) {
    setSynced(`${urlQuery}|${urlSegment}`);
    setValue(urlQuery);
    setSegment(urlSegment);
  }

  const [result, setResult] = useState<SuggestResult | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const trimmed = value.trim();

  const categoryRef = useRef<HTMLDivElement>(null);
  const categoryMenuRef = useRef<HTMLUListElement>(null);
  const [categoryOpen, setCategoryOpen] = useState(false);
  const categoryOptions = useMemo(() => [{ value: "", label: "Todas" }, ...perfumeSegments.filter(option => option.value)], []);
  const categoryLabel = categoryOptions.find(option => option.value === segment)?.label ?? "Todas";

  // Clic afuera o Escape cierran el menú de categoría, como cualquier listbox nativo.
  // El menú vive fuera de ".bar" (que recorta su contenido para redondear las
  // esquinas), así que se revisan dos refs en vez de un único ancestro común.
  useEffect(() => {
    if (!categoryOpen) return;
    function handleClick(event: MouseEvent) {
      const target = event.target as Node;
      if (!categoryRef.current?.contains(target) && !categoryMenuRef.current?.contains(target)) setCategoryOpen(false);
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setCategoryOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [categoryOpen]);

  // Sugerencias con espera corta; cada tecla cancela la petición anterior.
  useEffect(() => {
    if (trimmed.length < MIN_CHARS) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.suggest(trimmed, controller.signal)
        .then(data => { setResult(data); setActive(-1); })
        .catch(() => { /* abortada o sin conexión: se deja la última respuesta */ });
    }, DEBOUNCE_MS);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [trimmed]);

  const fresh = result && result.query === trimmed ? result : null;
  const showPanel = open && trimmed.length >= MIN_CHARS && fresh !== null;
  const searchText = fresh ? fresh.correctedQuery ?? fresh.text : trimmed;
  // Con una categoría elegida, el texto escrito no puede volver a fijar otra.
  const chips = useMemo(() => (fresh?.chips ?? []).filter(chip => !(segment && chip.key === "segment")), [fresh, segment]);
  const extra: Record<string, string> = segment ? { segment } : {};

  const { queries, products, brand } = useMemo(() => {
    if (!fresh) return { queries: [] as Option[], products: [] as Option[], brand: null as Option | null };
    const inSegment = (brandName: string) => !segment || perfumeSegmentForBrand(brandName) === segment;
    const matching = fresh.products.filter(product => inSegment(product.brand));
    const list: Option[] = [];
    if (fresh.correctedQuery) list.push({ kind: "query", id: "q-correction", text: fresh.correctedQuery, label: "correction" });
    // Búsquedas sugeridas: nombres reales de los perfumes que coinciden.
    const seen = new Set([searchText.toLowerCase()]);
    for (const product of matching) {
      const text = shortName(product.name, product.brand).toLowerCase();
      if (seen.has(text) || !text.includes(searchText.toLowerCase())) continue;
      seen.add(text);
      list.push({ kind: "query", id: `q-${text}`, text, label: "query" });
      if (list.length >= MAX_QUERIES - 1) break;
    }
    // "khamrah en Árabes": la categoría donde están los resultados.
    const topSegment = matching[0] ? perfumeSegmentForBrand(matching[0].brand) : null;
    if (!segment && topSegment && searchText) list.push({ kind: "query", id: `q-segment-${topSegment}`, text: searchText, segment: topSegment, label: "segment" });
    // La marca escrita, o si no la de los perfumes encontrados ("khamrah" → Lattafa).
    const brandMatch = fresh.brands.find(candidate => inSegment(candidate.name))
      ?? (matching[0] && matching[0].brand !== "Sin marca" && matching.slice(0, MAX_PRODUCTS).every(product => product.brand === matching[0].brand) ? { name: matching[0].brand } : undefined);
    return {
      queries: list.slice(0, MAX_QUERIES),
      products: matching.slice(0, MAX_PRODUCTS).map(product => ({ kind: "product" as const, id: `p-${product.id}`, product })),
      brand: brandMatch ? { kind: "brand" as const, id: `b-${brandMatch.name}`, name: brandMatch.name } : null,
    };
  }, [fresh, segment, searchText]);

  const options = useMemo<Option[]>(() => [
    ...queries,
    ...products,
    ...(brand ? [brand] : []),
    ...(fresh && fresh.total > 0 ? [{ kind: "all" as const, id: "all" }] : []),
  ], [queries, products, brand, fresh]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function go(url: string) {
    close();
    (document.activeElement as HTMLElement | null)?.blur();
    router.push(url);
  }

  function choose(option: Option | undefined) {
    if (option?.kind === "product") return go(`/perfumes/${encodeURIComponent(option.product.id)}`);
    if (option?.kind === "brand") return go(catalogUrl("", chips, { ...extra, brand: option.name }));
    if (option?.kind === "query") return go(catalogUrl(option.text, option.label === "segment" ? [] : chips, option.segment ? { segment: option.segment } : extra));
    // Sin sugerencias aún (Enter muy rápido) se busca el texto tal cual: el
    // catálogo igual interpreta la intención.
    if (!fresh) return go(catalogUrl(trimmed, [], extra));
    go(catalogUrl(searchText, chips, extra));
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (!options.length) return;
      event.preventDefault();
      setOpen(true);
      // -1 es el texto escrito: al pasar por un extremo se vuelve a él.
      const last = options.length - 1;
      setActive(current => event.key === "ArrowDown"
        ? (current >= last ? -1 : current + 1)
        : (current === -1 ? last : current - 1));
    } else if (event.key === "Escape") {
      close();
    }
  }

  const activeOption = active >= 0 && active < options.length ? options[active] : undefined;
  const optionDomId = (option: Option) => `${listId}-${option.id}`;
  const optionProps = (option: Option) => {
    const index = options.indexOf(option);
    return {
      id: optionDomId(option),
      role: "option" as const,
      "aria-selected": index === active,
      className: `${styles.option} ${index === active ? styles.optionActive : ""}`,
      onMouseEnter: () => setActive(index),
      onClick: () => choose(option),
    };
  };

  return (
    <form
      className={styles.search}
      role="search"
      onSubmit={event => {
        event.preventDefault();
        choose(activeOption);
      }}
    >
      <div className={styles.bar}>
        <div ref={categoryRef} className={`${styles.category} ${categoryOpen ? styles.categoryOpen : ""}`}>
          <button
            type="button"
            className={styles.categoryButton}
            aria-haspopup="listbox"
            aria-expanded={categoryOpen}
            onClick={() => setCategoryOpen(value => !value)}
          >
            <span className="srOnly">Categoría de búsqueda: </span>
            {categoryLabel}
          </button>
          <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 4.5l3 3 3-3" /></svg>
        </div>
        <span className={styles.leadingIcon} aria-hidden="true"><Icon name="search" size={18} /></span>
        <label className="srOnly" htmlFor={`${listId}-input`}>Buscar perfume</label>
        <input
          ref={inputRef}
          id={`${listId}-input`}
          value={value}
          onChange={event => { setValue(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onBlur={close}
          onKeyDown={onKeyDown}
          placeholder={PLACEHOLDER}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={`${listId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={showPanel && activeOption ? optionDomId(activeOption) : undefined}
        />
        {value && (
          <button
            type="button"
            className={styles.clear}
            aria-label="Borrar búsqueda"
            onMouseDown={event => event.preventDefault()}
            onClick={() => { setValue(""); setResult(null); inputRef.current?.focus(); }}
          >
            ×
          </button>
        )}
        <button className={styles.submit} aria-label="Buscar"><Icon name="search" size={20} /></button>
      </div>

      {categoryOpen && (
        <ul ref={categoryMenuRef} className={styles.categoryMenu} role="listbox" aria-label="Categoría de búsqueda">
          {categoryOptions.map(option => (
            <li
              key={option.value || "all"}
              role="option"
              aria-selected={option.value === segment}
              className={`${styles.categoryOption} ${option.value === segment ? styles.categoryOptionActive : ""}`}
              onClick={() => { setSegment(option.value); setActive(-1); setCategoryOpen(false); }}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}

      {showPanel && (
        // mousedown no quita el foco del input: así el clic llega a la opción.
        <div className={styles.panel} onMouseDown={event => event.preventDefault()}>
          <div role="listbox" id={`${listId}-list`} aria-label="Sugerencias de búsqueda">
            {queries.length > 0 && (
              <ul role="group" aria-labelledby={`${listId}-queries`} className={styles.group}>
                <li role="presentation" id={`${listId}-queries`} className={styles.heading}>Búsquedas</li>
                {queries.map(option => option.kind === "query" && (
                  <li key={option.id} {...optionProps(option)}>
                    <span className={styles.queryIcon} aria-hidden="true"><Icon name="search" size={16} /></span>
                    <span className={styles.queryText}>
                      {option.label === "correction" ? <>¿Quisiste decir <b>{option.text}</b>?</>
                        : option.label === "segment" ? <><b>{option.text}</b> en <span className={styles.accent}>{segmentName(option.segment ?? "")}</span></>
                        : <Highlight text={option.text} query={searchText} />}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {products.length > 0 && (
              <ul role="group" aria-labelledby={`${listId}-products`} className={styles.group}>
                <li role="presentation" id={`${listId}-products`} className={styles.heading}>Perfumes</li>
                {products.map(option => option.kind === "product" && (
                  <li key={option.id} {...optionProps(option)}>
                    <SuggestionImage product={option.product} />
                    <span className={styles.productText}>
                      <strong>{shortName(option.product.name, option.product.brand)}</strong>
                      <small>{option.product.brand} · {option.product.storeCount} {option.product.storeCount === 1 ? "tienda" : "tiendas"}</small>
                    </span>
                    {option.product.minPrice > 0 && (
                      <span className={styles.productPrice}>
                        <small>desde</small>
                        <strong>{money.format(option.product.minPrice)}</strong>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {(brand || fresh.total > 0) && (
              <ul role="group" aria-label="Más resultados" className={styles.footer}>
                {brand && brand.kind === "brand" && (
                  <li {...optionProps(brand)}>
                    <span className={styles.brandText}>Marca: <span className={styles.accent}>{brand.name}</span></span>
                  </li>
                )}
                {fresh.total > 0 && (
                  <li {...optionProps(options[options.length - 1])}>
                    <span className={styles.all}>Ver todos los resultados →</span>
                  </li>
                )}
              </ul>
            )}
          </div>

          {fresh.total === 0 && (
            <p className={styles.empty}>
              No encontramos perfumes para <strong>{trimmed}</strong>. Prueba solo con la marca o el nombre.
            </p>
          )}
        </div>
      )}
    </form>
  );
}

function SuggestionImage({ product }: { product: SuggestProduct }) {
  const [failed, setFailed] = useState<string[]>([]);
  const image = productImageCandidates(product).find(url => !failed.includes(url));
  return (
    <span className={styles.thumb} aria-hidden="true">
      {image && (
        <Image src={image} alt="" fill sizes="44px" unoptimized onError={() => setFailed(current => [...current, image])} />
      )}
    </span>
  );
}

/** Mismo aspecto sin lógica, mientras carga el componente (Suspense). */
export function SmartSearchFallback() {
  return (
    <form className={styles.search} role="search" action="/dashboard">
      <div className={styles.bar}>
        <span className={styles.leadingIcon} aria-hidden="true"><Icon name="search" size={18} /></span>
        <input name="q" placeholder={PLACEHOLDER} aria-label="Buscar perfume" />
        <button className={styles.submit} aria-label="Buscar"><Icon name="search" size={20} /></button>
      </div>
    </form>
  );
}
