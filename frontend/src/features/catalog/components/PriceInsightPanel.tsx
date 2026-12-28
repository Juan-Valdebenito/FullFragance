import type { ApiPrice, StorePriceHistoryPoint } from "@/shared/api/types";
import { priceInsight, type PriceInsight } from "../domain/priceInsight";
import styles from "./ProductDetail.module.css";
import d from "./detailV2.module.css";

const money = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const longDate = new Intl.DateTimeFormat("es-CL", { day: "numeric", month: "long", timeZone: "UTC" });
const dateLabel = (date: string) => longDate.format(new Date(`${date}T12:00:00Z`));

function verdictText({ verdict, current, currentStore, typical, lowest, lowestDate }: PriceInsight) {
  const difference = money.format(Math.abs(typical - current));
  switch (verdict) {
    case "flat":
      return `El precio más barato no se ha movido de ${money.format(current)} en todo el período. No hay señal de que esperar sirva.`;
    case "lowest":
      return `Buen momento: ${currentStore} lo tiene a ${money.format(current)}, el precio más bajo que hemos registrado en el período.`;
    case "below":
      return `Está ${difference} bajo su precio habitual, aunque el ${dateLabel(lowestDate)} se pudo comprar a ${money.format(lowest)}.`;
    case "above":
      return `Hoy está ${difference} sobre su precio habitual. Si no tienes apuro, puede convenir esperar: el ${dateLabel(lowestDate)} estuvo a ${money.format(lowest)}.`;
    default:
      return `Está en su precio habitual. El más bajo del período fue ${money.format(lowest)}, el ${dateLabel(lowestDate)}.`;
  }
}

/** Lectura del historial propio: si el precio de hoy es bueno o conviene esperar. */
export function PriceInsightPanel({ prices, storeHistory }: { prices: ApiPrice[]; storeHistory: StorePriceHistoryPoint[] }) {
  const insight = priceInsight(prices, storeHistory);
  if (!insight) return null;
  const facts = [
    { label: "Precio habitual", value: money.format(insight.typical) },
    { label: "Más bajo", value: money.format(insight.lowest) },
    { label: "Más alto", value: money.format(insight.highest) },
    { label: "Más veces la más barata", value: insight.leader ? `${insight.leader.storeName} (${insight.leader.dates} de ${insight.dates} fechas)` : "Empate entre tiendas" },
  ];
  return (
    <section className={d.insight} aria-labelledby="insight-title">
      <h2 id="insight-title">¿Conviene comprarlo hoy?</h2>
      <p>{verdictText(insight)}</p>
      <dl className={styles.facts}>
        {facts.map(fact => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
      </dl>
      <p className={d.matchNote}>Calculado con el precio más barato con stock de {insight.dates} fechas que registramos desde el {dateLabel(insight.since)}. El habitual es la mediana.</p>
    </section>
  );
}
