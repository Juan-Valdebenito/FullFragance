"use client";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { api, ApiError, productImageCandidates } from "@/shared/api/client";
import type { ApiPrice, Comparison, PriceHistoryPoint, ProductDetailResult, StorePriceHistoryPoint } from "@/shared/api/types";
import { BrandIcon } from "@/shared/components/BrandIcon";
import { useImageFallback } from "@/shared/hooks/useImageFallback";
import { readCatalogReturn } from "@/shared/navigation/catalogReturn";
import { isCollaboratorStore } from "../domain/stores";
import { OutboundLink } from "@/shared/analytics/OutboundLink";
import styles from "./ProductDetail.module.css";
import d from "./detailV2.module.css";
import { DupePanel } from "./DupePanel";
import { FavoriteButton } from "./FavoriteButton";
import { PriceInsightPanel } from "./PriceInsightPanel";
import { WatchButton } from "./CatalogCard";
import { ACCOUNTS_ENABLED } from "@/shared/auth/accounts";
import { concentrationLabel, genderLabel, segmentLabel, shortName, sizeLabel } from "../domain/display";
import { perfumeSegmentForBrand, perfumeSegments } from "../domain/segment";

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const detailDate = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", year: "numeric" });
const shortDate = new Intl.DateTimeFormat("es-CL", { day: "2-digit", month: "short" });
const stores: Record<string, string> = {
  Sephora: "https://www.sephora.cl",
  Falabella: "https://www.falabella.com/falabella-cl",
  Ripley: "https://simple.ripley.cl",
  "Alisha Perfumes": "https://alishaperfumes.cl",
  "Silk Perfumes": "https://silkperfumes.cl",
  "Elite Perfumes": "https://www.eliteperfumes.cl",
  Cosmetic: "https://cosmetic.cl",
  Paris: "https://www.paris.cl",
  ABC: "https://www.abc.cl",
  Preunic: "https://preunic.cl",
  "L'Odoro": "https://www.lodoro.cl",
  "Le Paris Parfums": "https://leparisparfums.com",
  "Dreams Parfums": "https://dreamsparfums.cl",
  Hites: "https://www.hites.com",
  "La Polar": "https://www.lapolar.cl",
  Avinari: "https://avinari.cl",
};

const isAvailable = (price: ApiPrice) => price.available !== false;

// Un precio por tienda (el más bajo), primero las que tienen stock y luego de
// más barata a más cara. Así "Mejor precio" nunca cae en una tienda agotada.
function offersByStore(prices: ApiPrice[]) {
  const cheapestByStore = new Map<string, ApiPrice>();
  for (const price of prices) {
    const storeKey = price.storeId || price.storeName;
    const current = cheapestByStore.get(storeKey);
    if (!current || price.price < current.price) cheapestByStore.set(storeKey, price);
  }
  return [...cheapestByStore.values()].sort(
    (a, b) => Number(isAvailable(b)) - Number(isAvailable(a)) || a.price - b.price,
  );
}

function storeUrl(price: ApiPrice, productName: string) {
  return price.productUrl
    ?? stores[price.storeName]
    ?? `https://www.google.com/search?q=${encodeURIComponent(`${productName} ${price.storeName}`)}`;
}

function volumeInMl(unit: string, isSet = false) {
  if (isSet) return null;
  const match = unit.match(/(\d+(?:[.,]\d+)?)\s*ml\b/i);
  if (!match) return null;
  const volume = Number(match[1].replace(",", "."));
  return Number.isFinite(volume) && volume > 0 ? volume : null;
}

const chartColors = ["var(--chart-series-1)", "var(--chart-series-2)", "var(--chart-series-3)", "var(--chart-series-4)", "var(--chart-series-5)", "var(--chart-series-6)"];

type ChartPoint = StorePriceHistoryPoint & { isCurrent?: boolean };

function PriceHistory({ history, storeHistory = [], prices = [] }: { history: PriceHistoryPoint[]; storeHistory?: StorePriceHistoryPoint[]; prices?: ApiPrice[] }) {
  // Compatibilidad con historiales ya guardados antes de exponer cada tienda.
  const historical = storeHistory.length
    ? storeHistory
    : history.map(point => ({ date: point.date, price: point.minPrice, storeId: point.storeName, storeName: point.storeName, available: point.available }));
  // Una oferta vigente también se muestra aunque esa tienda todavía no tenga
  // historial. Es un punto "actual", no una observación retroactiva.
  const today = new Date().toISOString().slice(0, 10);
  const currentPoints: ChartPoint[] = prices
    .filter(price => price.price > 0)
    .map(price => ({ date: today, price: price.price, storeId: price.storeId, storeName: price.storeName, available: price.available !== false, isCurrent: true }));
  const observations: ChartPoint[] = [...historical, ...currentPoints.filter(current => !historical.some(point => point.storeId === current.storeId && point.date === current.date))];
  const allDates = [...new Set(observations.map(point => point.date))].sort();
  const [from, setFrom] = useState("");
  const [until, setUntil] = useState("");
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  if (!observations.length) {
    return (
      <section className={styles.historyPanel} aria-labelledby="history-title">
        <h2 id="history-title">Historial de precios</h2>
        <p className={styles.historyEmpty}>El historial comenzará con la próxima sincronización de esta fragancia.</p>
      </section>
    );
  }

  const earliest = allDates[0];
  const latestDate = allDates.at(-1)!;
  const visible = observations.filter(point => (!from || point.date >= from) && (!until || point.date <= until));
  const dates = [...new Set(visible.map(point => point.date))].sort();
  const width = 900;
  const height = 220;
  const padding = { top: 18, right: 24, bottom: 48, left: 82 };
  const visiblePrices = visible.map(point => point.price);
  if (!visiblePrices.length) {
    return (
      <section className={styles.historyPanel} aria-labelledby="history-title">
        <div className={styles.historyHeading}><div><span className={styles.historyEyebrow}>EVOLUCIÓN DEL PRECIO</span><h2 id="history-title">Precio histórico por tienda</h2></div></div>
        <p className={styles.historyEmpty}>No hay precios registrados dentro del período seleccionado.</p>
      </section>
    );
  }
  const rawMin = Math.min(...visiblePrices);
  const rawMax = Math.max(...visiblePrices);
  const spread = Math.max(rawMax - rawMin, rawMin * .05, 1000);
  const min = Math.max(0, rawMin - spread * .12);
  const max = rawMax + spread * .12;
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const times = dates.map(date => Date.parse(`${date}T00:00:00Z`));
  const timeSpan = times.at(-1)! - times[0];
  const x = (date: string) => padding.left + (timeSpan === 0 ? chartWidth / 2 : (Date.parse(`${date}T00:00:00Z`) - times[0]) * chartWidth / timeSpan);
  const y = (price: number) => padding.top + (max - price) * chartHeight / (max - min);
  const dateLabel = (date: string) => shortDate.format(new Date(`${date}T12:00:00`));
  const activeDate = dates.includes(selectedDate ?? "") ? selectedDate! : dates.at(-1)!;
  const active = visible.filter(point => point.date === activeDate);
  const stores = [...new Map([...prices.map(price => [price.storeId, price.storeName] as const), ...observations.map(point => [point.storeId, point.storeName] as const)]).entries()]
    .map(([id, name], index) => ({ id, name, color: chartColors[index % chartColors.length] }));
  const storesWithHistory = new Set(historical.map(point => point.storeId)).size;
  const ticks = Array.from({ length: 5 }, (_, index) => min + (max - min) * index / 4);
  const baseline = height - padding.bottom;
  const labelEvery = Math.max(1, Math.ceil(dates.length / 12));

  const chart = (
    <>
      <div className={styles.historyHeading}>
        <div>
          <h2 id="history-title">Precio histórico por tienda</h2>
          <p className={styles.historyCoverage}>{stores.length} ofertas vigentes · {storesWithHistory} con historial · los círculos vacíos muestran un precio actual sin historial.</p>
        </div>
        <div className={styles.historyFilters}>
          <label>Desde<input type="date" min={earliest} max={until || latestDate} value={from} onChange={event => setFrom(event.target.value)} /></label>
          <label>Hasta<input type="date" min={from || earliest} max={latestDate} value={until} onChange={event => setUntil(event.target.value)} /></label>
        </div>
      </div>
      <div className={styles.chartScroller} onPointerMove={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const position = (event.clientX - bounds.left) / bounds.width * width;
        const closest = dates.reduce((best, date) => Math.abs(x(date) - position) < Math.abs(x(best) - position) ? date : best, dates[0]);
        setSelectedDate(closest);
      }}>
        <svg className={styles.historyChart} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Precios de oferta por tienda entre ${dateLabel(dates[0])} y ${dateLabel(dates.at(-1)!)}`}>
          {ticks.map(price => (
            <g key={price}>
              <line className={styles.chartGrid} x1={padding.left} x2={width - padding.right} y1={y(price)} y2={y(price)} />
              <text className={styles.chartPriceLabel} x={padding.left - 10} y={y(price) + 4}>{money.format(price)}</text>
            </g>
          ))}
          {stores.map(store => {
            const points = visible.filter(point => point.storeId === store.id);
            const recorded = points.filter(point => !point.isCurrent);
            return <g key={store.id}>{recorded.length > 1 && <polyline className={styles.chartLine} style={{ stroke: store.color }} points={recorded.map(point => `${x(point.date)},${y(point.price)}`).join(" ")} />}{points.map(point => <circle key={`${point.storeId}-${point.date}-${point.isCurrent ? "current" : "history"}`} className={styles.chartPoint} style={{ fill: point.isCurrent ? "var(--surface-lowest)" : store.color, stroke: store.color }} cx={x(point.date)} cy={y(point.price)} r={point.isCurrent ? "5" : "4"} />)}</g>;
          })}
          <line className={styles.chartCursor} x1={x(activeDate)} x2={x(activeDate)} y1={padding.top} y2={baseline} />
          {dates.map((date, index) => (index % labelEvery === 0 || index === dates.length - 1) && <text key={date} className={styles.chartDateLabel} x={x(date)} y={height - 16} textAnchor="middle">{dateLabel(date)}</text>)}
          <text className={styles.chartAxisTitle} x="20" y={height / 2} transform={`rotate(-90 20 ${height / 2})`}>Precio</text>
        </svg>
      </div>
      <div className={styles.historyLegend} aria-label="Tiendas">
        {stores.map(store => {
          const records = visible.filter(point => point.storeId === store.id && !point.isCurrent).length;
          return <span key={store.id}><i style={{ backgroundColor: store.color }} />{store.name} <small>{records ? `(${records} ${records === 1 ? "registro" : "registros"})` : "(precio actual)"}</small></span>;
        })}
      </div>
      <div className={styles.historyReadout}>
        <div><span>{dateLabel(activeDate)}</span><strong>{active.length} tienda{active.length === 1 ? "" : "s"} registrada{active.length === 1 ? "" : "s"}</strong></div>
        <ul className={styles.historyValues}>{active.map(point => <li key={point.storeId}><span>{point.storeName}{point.isCurrent ? " · actual" : ""}</span><strong>{money.format(point.price)}</strong></li>)}</ul>
      </div>
      {dates.length > 1 && <label className={styles.historyControl}>
        <span>Explorar fecha <small>{dateLabel(activeDate)}</small></span>
        <input type="range" min="0" max={dates.length - 1} value={dates.indexOf(activeDate)} onChange={event => setSelectedDate(dates[Number(event.target.value)])} aria-valuetext={`${dateLabel(activeDate)}: ${active.map(point => `${point.storeName} ${money.format(point.price)}`).join(", ")}`} />
      </label>}
      <details className={styles.historyData}>
        <summary>Ver datos del gráfico en tabla</summary>
        <div><table><caption>Precios registrados por fecha y tienda</caption><thead><tr><th>Fecha</th><th>Tienda</th><th>Precio</th><th>Tipo</th></tr></thead><tbody>{visible.map(point => <tr key={`${point.storeId}-${point.date}-${point.isCurrent ? "current" : "history"}`}><td>{dateLabel(point.date)}</td><td>{point.storeName}</td><td>{money.format(point.price)}</td><td>{point.isCurrent ? "Precio actual" : "Historial"}</td></tr>)}</tbody></table></div>
      </details>
    </>
  );

  return (
    <section className={styles.historyPanel} aria-label="Historial de precios">
      {allDates.length < 3 ? (
        <>
          <h2>Precio histórico por tienda</h2>
          <p className={styles.historyEmpty}>{allDates.length} {allDates.length === 1 ? "fecha registrada" : "fechas registradas"} · precios desde {money.format(Math.min(...observations.map(point => point.price)))}.</p>
          <details className={styles.historyData}>
            <summary>Ver gráfico y datos</summary>
            {chart}
          </details>
        </>
      ) : chart}
    </section>
  );
}

type DisplayedOffer = { key: string; storeId: string; storeName: string; price: number | null; available?: boolean; isBest: boolean; affiliate: boolean; href: string };

const VISIBLE_OFFERS = 5;

function storeInitials(name: string) {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? name).slice(0, 2)).toUpperCase();
}

/** Lista de tiendas: Mercado Libre primero; las demás de la más barata a la más cara. */
function OfferList({ offers, productId, productName, updated, total, verified }: { offers: DisplayedOffer[]; productId: string; productName: string; updated: string | null; total: number; verified: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const hidden = Math.max(0, offers.length - VISIBLE_OFFERS);
  return (
    <section className={d.offers} aria-labelledby="offers-title">
      <div className={d.offersHead}>
        <h2 id="offers-title">{total === 1 ? "Precio en 1 tienda" : `Precios en ${total} tiendas`}</h2>
        {updated && <span>Actualizado {updated}</span>}
      </div>
      {offers.length ? (
        <div className={d.offerBox}>
          <ol className={d.offerList} data-expanded={expanded}>
            {offers.map(price => {
              const available = price.available !== false;
              const note = price.price === null ? "Precio en la tienda" : price.isBest ? "Mejor precio" : available ? "En stock" : "Sin stock";
              return (
                <li key={price.key} className={`${d.offerRow} ${available ? "" : d.offerSoldOut}`}>
                  <span className={d.initials} aria-hidden="true">{storeInitials(price.storeName)}</span>
                  <span className={d.offerStore}>
                    <strong>{price.storeName}</strong>
                    {isCollaboratorStore(price.storeId) && <span className={styles.collaboratorBadge}>Colaboradora</span>}
                    <small className={price.isBest ? d.noteBest : undefined}>{note}</small>
                  </span>
                  <strong className={d.offerPrice}>{price.price === null ? "Ver precio" : money.format(price.price)}</strong>
                  <OutboundLink
                    store={price.storeId}
                    productId={productId}
                    page={price.affiliate ? "detail" : "comparison"}
                    className={`${d.offerLink} ${isCollaboratorStore(price.storeId) ? d.offerLinkGold : ""}`}
                    href={price.href}
                    target="_blank"
                    rel={price.affiliate ? "sponsored noopener noreferrer" : "noopener noreferrer"}
                    aria-label={`Ver ${productName} en ${price.storeName}`}
                  >
                    <span className={d.offerLinkText}>Ver tienda</span>
                    <svg className={d.chevron} width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M8 4l6 6-6 6" /></svg>
                  </OutboundLink>
                </li>
              );
            })}
          </ol>
          {hidden > 0 && (
            <button type="button" className={d.moreStores} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
              {expanded ? "Ver menos tiendas" : <><span className={d.desktopText}>Ver las {hidden} tiendas restantes</span><span className={d.mobileText}>Ver {hidden} tiendas más</span></>}
            </button>
          )}
        </div>
      ) : (
        <p className={styles.noOffers}>Todavía no hay precios disponibles.</p>
      )}
      {verified && (
        <p className={d.matchNote}>Verificamos que es el mismo perfume, formato y concentración en cada tienda.</p>
      )}
      {offers.some(offer => offer.affiliate) && (
        <p className={d.matchNote}>Mercado Libre aparece primero y su enlace es de afiliado: podemos recibir una comisión si compras ahí. No cambia el precio que pagas ni participa en el mejor precio.</p>
      )}
    </section>
  );
}

interface ProductDetailProps {
  productId: string;
  /**
   * URL de vuelta al catálogo desde un enlace antiguo con ?back=.
   * Si no se pasa, usa el filtro recordado en sessionStorage o /dashboard.
   */
  backHref?: string;
  /** Datos pedidos en el servidor. Sin ellos, el componente los pide en el navegador. */
  initialResult?: ProductDetailResult | null;
}

const noSubscription = () => () => {};

export function ProductDetail({ productId, backHref: backHrefProp, initialResult = null }: ProductDetailProps) {
  // Sin ?back= (enlaces nuevos) se usa el filtro recordado al salir del
  // catálogo. sessionStorage no existe en el servidor: ahí vale /dashboard.
  const rememberedBack = useSyncExternalStore(noSubscription, () => readCatalogReturn("/dashboard"), () => "/dashboard");
  const backHref = backHrefProp ?? rememberedBack;
  const [result, setResult] = useState<ProductDetailResult | null>(initialResult);
  const [error, setError] = useState("");
  const [similar, setSimilar] = useState<Comparison[]>([]);

  const loadProduct = useCallback(() => {
    return Promise.all([api.productPrices(productId), api.productDupes(productId).catch(() => null)])
      .then(([data, dupes]) => setResult({ ...data, dupes }))
      .catch(reason => setError(reason instanceof ApiError ? reason.message : "No se pudo cargar el perfume."));
  }, [productId]);

  // Respaldo: si el servidor no obtuvo los datos (backend en cold start), se
  // reintenta desde el navegador.
  useEffect(() => {
    if (initialResult) return;
    void loadProduct();
  }, [initialResult, loadProduct]);

  const offers = useMemo(() => offersByStore(result?.prices ?? []), [result]);
  const buyable = offers.filter(isAvailable);
  const best = buyable[0];
  const hasComparison = offers.length > 1;
  const savings = buyable.length > 1 ? buyable[buyable.length - 1].price - buyable[0].price : 0;

  // Si está en una sola tienda, se buscan otras versiones que sí se comparan.
  useEffect(() => {
    if (!result || hasComparison) return;
    api.similarProducts(productId).then(setSimilar).catch(() => setSimilar([]));
  }, [productId, result, hasComparison]);

  const product = result?.product ?? null;
  const imageCandidates = useMemo(() => (product ? productImageCandidates(product) : []), [product]);
  const { image, markFailed } = useImageFallback(imageCandidates);

  if (!product) {
    return (
      <main className={`container ${styles.state}`}>
        {error ? (
          <>
            <p>{error}</p>
            <div className={styles.stateActions}><button type="button" onClick={() => { setError(""); void loadProduct(); }}>Reintentar</button><Link prefetch={false} href={backHref}>Volver al catálogo</Link></div>
          </>
        ) : (
          <p aria-busy="true">Cargando perfume…</p>
        )}
      </main>
    );
  }

  const fullName = `${product.brand} ${product.name}`;
  // Mercado Libre va primero en la lista, tenga precio o no, y se ve igual que
  // las demás tiendas. Sus precios manuales nunca participan del comparador.
  const displayedOffers = [
    ...(result?.affiliateLinks ?? [])
      .filter(link => link.active && link.productId)
      .map(link => ({
        key: `affiliate-${link.id}`,
        storeId: "mercadolibre",
        storeName: "Mercado Libre",
        price: link.manualPrice,
        available: true,
        isBest: false,
        affiliate: true,
        href: link.affiliateUrl,
      })),
    ...offers.map(price => ({
      ...price,
      key: `store-${price.storeId}-${price.storeName}`,
      isBest: price === best,
      affiliate: false,
      href: storeUrl(price, fullName),
    })),
  ];
  // La descripción de la tienda no se muestra: es texto ajeno y repetido en
  // otros sitios. Las notas deducidas del nombre (notesInferred) tampoco.
  const notes = product.notesInferred ? [] : product.olfactoryNotes ?? [];
  const facts = [
    { label: "Marca", value: product.brand !== "Sin marca" ? product.brand : null },
    { label: "Presentación", value: product.unit || null },
    { label: "Público", value: product.gender || null },
    { label: "Tiendas", value: offers.length ? `${offers.length} ${offers.length === 1 ? "tienda" : "tiendas"}` : null },
  ].filter(fact => fact.value);
  const volume = volumeInMl(product.unit, product.isSet);
  const latestHistory = result?.history.at(-1);
  const segment = perfumeSegmentForBrand(product.brand);
  const segmentLink = perfumeSegments.find(option => option.value === segment);
  const title = shortName(product.name, product.brand);
  const tags = [concentrationLabel(product.name), sizeLabel(product.unit, product.name), genderLabel(product.gender), product.isSet ? "Set o kit" : ""].filter(Boolean);
  const next = buyable[1];
  const storeTotal = displayedOffers.length;

  return (
    <main className={`container ${styles.main} ${d.page}`}>
      {/* Breadcrumb con vuelta al estado exacto del catálogo */}
      <nav className={d.breadcrumb} aria-label="Ruta">
        <Link prefetch={false} href={backHref}>Catálogo</Link>
        <span aria-hidden="true">›</span>
        {segmentLink && <><Link prefetch={false} href={`/dashboard?segment=${segment}`}>{segmentLink.label}</Link><span aria-hidden="true">›</span></>}
        <Link prefetch={false} href={`/dashboard?brand=${encodeURIComponent(product.brand)}`}>{product.brand}</Link>
        <span aria-hidden="true">›</span>
        <span aria-current="page">{title}</span>
      </nav>

      {/* Escritorio: columna izquierda fija (imagen + "Sobre este perfume"),
          derecha con precios; abajo notas/alternativas a todo el ancho.
          Bajo 1024 px la columna izquierda se disuelve (display: contents) y
          el orden vuelve a ser imagen, precios, notas, sobre este perfume. */}
      <section className={d.top}>
        {/* El sticky se limita a esta fila: no puede bajar sobre las notas. */}
        <div className={d.columns}>
        <div className={d.leftCol}>
        <div className={d.gallery}>
          <Link prefetch={false} className={d.back} href={backHref} aria-label="Volver al catálogo">
            <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 4l-6 6 6 6" /></svg>
          </Link>
          {offers.length > 1 && <span className={d.storesBadge}>En {offers.length} tiendas</span>}
          <div className={d.visual}>
            {image ? (
              <Image
                src={image}
                unoptimized
                alt={`${product.name} de ${product.brand}`}
                fill
                priority
                sizes="(max-width: 900px) 100vw, 45vw"
                onError={() => markFailed(image)}
              />
            ) : (
              <span className={d.placeholder}><BrandIcon size={96} /></span>
            )}
          </div>
        </div>
          {facts.length > 0 && <section className={`${styles.details} ${d.about}`} aria-labelledby="about-title">
            <h2 id="about-title">Sobre este perfume</h2>
            <div className={styles.about}>
              <div className={styles.aboutText}>
                <dl className={styles.facts}>
                  {facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
                </dl>
              </div>
            </div>
          </section>}
        </div>

        <div className={d.info}>
          <div>
            <span className={d.eyebrow}>{product.brand} · {segmentLabel(product.brand)}</span>
            <h1 className={d.title}>{title}</h1>
            {title !== product.name && <p className="srOnly">{product.name}</p>}
            {tags.length > 0 && (
              <>
                <ul className={d.tags} aria-label="Características">{tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
                <p className={d.metaLine}>{tags.join(" · ")}</p>
              </>
            )}
          </div>

          {best ? (
            <div className={d.bestBox}>
              <div className={d.bestText}>
                <span className={d.bestLabel}>
                  Mejor precio hoy · <strong>{best.storeName}</strong>
                  {isCollaboratorStore(best.storeId) && <span className={styles.collaboratorBadge}>Tienda colaboradora</span>}
                </span>
                <strong className={d.bestPrice}>{money.format(best.price)}</strong>
                {next && next.price > best.price && <span className={d.bestNote}>{money.format(next.price - best.price)} menos que la siguiente tienda</span>}
                {savings > 0 && next && savings !== next.price - best.price && <span className={d.bestNote}>Ahorras hasta {money.format(savings)} frente a la más cara</span>}
                <span className={d.bestMeta}>{hasComparison ? `${offers.length} tiendas comparadas · ` : ""}disponible en {buyable.length} de {offers.length}{volume ? ` · ${money.format(best.price / volume)} / ml` : ""}</span>
              </div>
              <div className={d.bestActions}>
                <OutboundLink
                  store={best.storeId}
                  productId={product.id}
                  page="detail"
                  className={`${d.buyButton} ${isCollaboratorStore(best.storeId) ? d.buyButtonGold : ""}`}
                  href={storeUrl(best, fullName)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ir a la tienda <span aria-hidden="true">→</span>
                </OutboundLink>
                <FavoriteButton productId={product.id} aliases={product.aliases} large overlay={false} />
                <WatchButton id={product.id} aliases={product.aliases} price={best.price} />
              </div>
            </div>
          ) : (
            <div className={d.bestBox}>
              <div className={d.bestText}>
                <span className={d.bestLabel}>{offers.length ? "Sin stock por ahora" : "Aún sin precios para comparar"}</span>
                <span className={d.bestNote}>{offers.length ? (ACCOUNTS_ENABLED ? "Ninguna tienda lo tiene disponible hoy. Guárdalo y te mostramos si vuelve o baja." : "Ninguna tienda lo tiene disponible hoy. Guárdalo en favoritos para encontrarlo fácilmente más adelante.") : "Todavía no encontramos este perfume en las tiendas que seguimos."}</span>
              </div>
              <div className={d.bestActions}>
                <FavoriteButton productId={product.id} aliases={product.aliases} large overlay={false} />
                <WatchButton id={product.id} aliases={product.aliases} />
              </div>
            </div>
          )}

          <OfferList
            offers={displayedOffers}
            productId={product.id}
            productName={product.name}
            updated={latestHistory ? detailDate.format(new Date(`${latestHistory.date}T12:00:00`)) : null}
            total={storeTotal}
            verified={hasComparison}
          />

          <PriceInsightPanel prices={offers} storeHistory={result?.storeHistory ?? []} />
        </div>
        </div>

        {(notes.length > 0 || Boolean(result?.dupes?.alternatives.length || result?.dupes?.inspirations.length)) && (
          <div className={d.lower}>
            {notes.length > 0 && (
              <section className={d.notes} aria-labelledby="notes-title">
                <h2 id="notes-title">Notas olfativas</h2>
                <ul className={d.noteGrid}>
                  {notes.map(note => (
                    <li key={note.id}>
                      <span>{note.family}</span>
                      <strong>{note.name}</strong>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <DupePanel data={result?.dupes} />
          </div>
        )}
      </section>

      <PriceHistory history={result?.history ?? []} storeHistory={result?.storeHistory} prices={result?.prices ?? []} />

      {!hasComparison && similar.length > 0 && (
        <section className={styles.similarPanel} aria-labelledby="similar-title">
          <h2 id="similar-title">Otras versiones que sí se pueden comparar</h2>
          <p>Mismo perfume en otro tamaño o concentración, disponible en varias tiendas.</p>
          <div className={styles.similarList}>
            {similar.map(item => (
              <Link prefetch={false} key={item.product.id} href={`/perfumes/${item.product.id}`} className={styles.similarItem}>
                <strong>{item.product.name}</strong>
                <small>En {item.product.matchedStores ?? item.prices.length} tiendas{item.product.unit ? ` · ${item.product.unit}` : ""}</small>
                {item.minPrice ? <span>desde {money.format(item.minPrice)}</span> : null}
              </Link>
            ))}
          </div>
        </section>
      )}

    </main>
  );
}
