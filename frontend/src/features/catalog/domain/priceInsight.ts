import type { ApiPrice, StorePriceHistoryPoint } from "@/shared/api/types";

/** Con menos fechas no se afirma si el precio de hoy es bueno o malo. */
export const MIN_INSIGHT_DATES = 10;

export type PriceInsight = {
  verdict: "lowest" | "below" | "typical" | "above" | "flat";
  current: number;
  currentStore: string;
  lowest: number;
  lowestDate: string;
  highest: number;
  /** Mediana del precio más barato de cada fecha. */
  typical: number;
  dates: number;
  since: string;
  /** Tienda que más fechas tuvo el precio más bajo; null si hay empate. */
  leader: { storeName: string; dates: number } | null;
};

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/**
 * Compara el mejor precio de hoy con el más barato de cada fecha registrada.
 * Sólo cuenta precios con stock: uno agotado no se podía comprar.
 */
export function priceInsight(prices: ApiPrice[], storeHistory: StorePriceHistoryPoint[]): PriceInsight | null {
  const best = prices.filter(price => price.available !== false && price.price > 0).sort((a, b) => a.price - b.price)[0];
  if (!best) return null;

  const byDate = new Map<string, StorePriceHistoryPoint[]>();
  for (const point of storeHistory) {
    if (!point.available || !(point.price > 0)) continue;
    byDate.set(point.date, [...(byDate.get(point.date) ?? []), point]);
  }
  if (byDate.size < MIN_INSIGHT_DATES) return null;

  const wins = new Map<string, number>();
  const daily = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, points]) => {
    const price = Math.min(...points.map(point => point.price));
    for (const name of new Set(points.filter(point => point.price === price).map(point => point.storeName))) {
      wins.set(name, (wins.get(name) ?? 0) + 1);
    }
    return { date, price };
  });

  const amounts = daily.map(day => day.price);
  const lowest = Math.min(...amounts);
  const highest = Math.max(...amounts);
  const typical = median(amounts);
  const current = best.price;
  const ranking = [...wins.entries()].sort((a, b) => b[1] - a[1]);
  const tied = ranking.length > 1 && ranking[0][1] === ranking[1][1];

  const verdict = current === lowest && current === highest ? "flat"
    : current <= lowest ? "lowest"
    : current <= typical * 0.97 ? "below"
    : current >= typical * 1.03 ? "above"
    : "typical";

  return {
    verdict,
    current,
    currentStore: best.storeName,
    lowest,
    lowestDate: daily.findLast(day => day.price === lowest)!.date,
    highest,
    typical,
    dates: daily.length,
    since: daily[0].date,
    leader: tied ? null : { storeName: ranking[0][0], dates: ranking[0][1] },
  };
}
